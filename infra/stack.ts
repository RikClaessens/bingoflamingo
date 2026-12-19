import { resolve } from "node:path";
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import type { Construct } from "constructs";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as api from "aws-cdk-lib/aws-apigatewayv2";
import {
  HttpLambdaIntegration,
  WebSocketLambdaIntegration,
} from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import * as logs from "aws-cdk-lib/aws-logs";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as deployment from "aws-cdk-lib/aws-s3-deployment";

type Props = StackProps & {
  stage: "dev" | "prod";
  customDomain?: { name: string; hostedZoneId: string; certificate: acm.ICertificate };
};
export class BingoStack extends Stack {
  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props);
    const table = new dynamodb.Table(this, "Games", {
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "expiresAt",
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const bucket = new s3.Bucket(this, "Frontend", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const keyParameter = `/bingoflamingo/${props.stage}/youtube-api-key`;
    const spotifyClientId = `/bingoflamingo/${props.stage}/spotify-client-id`;
    const spotifyClientSecret = `/bingoflamingo/${props.stage}/spotify-client-secret`;
    const backend = new NodejsFunction(this, "Backend", {
      entry: resolve("backend/handler.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_26_X,
      architecture: lambda.Architecture.ARM_64,
      timeout: Duration.seconds(30),
      memorySize: 256,
      environment: {
        TABLE_NAME: table.tableName,
        FEEDBACK_EMAIL: "hello@huskey.nl",
        YOUTUBE_KEY_PARAMETER: keyParameter,
        SPOTIFY_CLIENT_ID_PARAMETER: spotifyClientId,
        SPOTIFY_CLIENT_SECRET_PARAMETER: spotifyClientSecret,
      },
      bundling: { minify: true, sourceMap: true, externalModules: [], forceDockerBundling: false },
      logGroup: new logs.LogGroup(this, "Logs", {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    table.grantReadWriteData(backend);
    const realtime = new NodejsFunction(this, "QuizRealtime", {
      entry: resolve("backend/quiz-realtime.ts"),
      handler: "websocketHandler",
      runtime: lambda.Runtime.NODEJS_26_X,
      architecture: lambda.Architecture.ARM_64,
      environment: { TABLE_NAME: table.tableName },
      bundling: { minify: true, sourceMap: true, externalModules: [], forceDockerBundling: false },
      logGroup: new logs.LogGroup(this, "QuizRealtimeLogs", {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    table.grantReadWriteData(realtime);
    const wsIntegration = new WebSocketLambdaIntegration("QuizSocketIntegration", realtime);
    const socket = new api.WebSocketApi(this, "QuizSocket", {
      connectRouteOptions: { integration: wsIntegration },
      disconnectRouteOptions: { integration: wsIntegration },
    });
    socket.addRoute("subscribe", { integration: wsIntegration });
    const socketStage = new api.WebSocketStage(this, "QuizSocketStage", {
      webSocketApi: socket,
      stageName: "live",
      autoDeploy: true,
    });
    socketStage.grantManagementApiAccess(backend);
    socketStage.grantManagementApiAccess(realtime);
    backend.addEnvironment("WEBSOCKET_URL", socketStage.url);
    backend.addEnvironment("WEBSOCKET_MANAGEMENT_URL", socketStage.callbackUrl);
    realtime.addEnvironment("WEBSOCKET_MANAGEMENT_URL", socketStage.callbackUrl);
    backend.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ssm:GetParameter"],
        resources: [
          `arn:${this.partition}:ssm:${this.region}:${this.account}:parameter${keyParameter}`,
          `arn:${this.partition}:ssm:${this.region}:${this.account}:parameter${spotifyClientId}`,
          `arn:${this.partition}:ssm:${this.region}:${this.account}:parameter${spotifyClientSecret}`,
        ],
      }),
    );
    backend.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ses:SendEmail"],
        resources: [
          `arn:${this.partition}:ses:${this.region}:${this.account}:identity/hello@huskey.nl`,
        ],
      }),
    );
    const http = new api.HttpApi(this, "Api");
    const create = http.addRoutes({
      path: "/api/games",
      methods: [api.HttpMethod.POST],
      integration: new HttpLambdaIntegration("Create", backend),
    });
    const feedback = http.addRoutes({
      path: "/api/feedback",
      methods: [api.HttpMethod.POST],
      integration: new HttpLambdaIntegration("Feedback", backend),
    });
    const youtube = http.addRoutes({
      path: "/api/youtube",
      methods: [api.HttpMethod.POST],
      integration: new HttpLambdaIntegration("Youtube", backend),
    });
    const spotify = http.addRoutes({
      path: "/api/spotify",
      methods: [api.HttpMethod.POST],
      integration: new HttpLambdaIntegration("Spotify", backend),
    });
    const quizzes = http.addRoutes({
      path: "/api/quizzes",
      methods: [api.HttpMethod.POST],
      integration: new HttpLambdaIntegration("CreateQuiz", backend),
    });
    const quizRoutes = http.addRoutes({
      path: "/api/quizzes/{proxy+}",
      methods: [api.HttpMethod.GET, api.HttpMethod.POST, api.HttpMethod.PUT],
      integration: new HttpLambdaIntegration("QuizRoutes", backend),
    });
    http.addRoutes({
      path: "/api/{proxy+}",
      methods: [api.HttpMethod.ANY],
      integration: new HttpLambdaIntegration("Routes", backend),
    });
    const stage = http.defaultStage?.node.defaultChild;
    if (stage instanceof api.CfnStage) {
      stage.node.addDependency(
        ...create,
        ...feedback,
        ...youtube,
        ...spotify,
        ...quizzes,
        ...quizRoutes,
      );
      stage.defaultRouteSettings = { throttlingBurstLimit: 200, throttlingRateLimit: 100 };
      stage.routeSettings = {
        "POST /api/games": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
        "POST /api/feedback": { ThrottlingBurstLimit: 3, ThrottlingRateLimit: 1 },
        "POST /api/youtube": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
        "POST /api/spotify": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
        "POST /api/quizzes": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
        "GET /api/quizzes/{proxy+}": { ThrottlingBurstLimit: 600, ThrottlingRateLimit: 400 },
        "POST /api/quizzes/{proxy+}": { ThrottlingBurstLimit: 300, ThrottlingRateLimit: 200 },
        "PUT /api/quizzes/{proxy+}": { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 },
      };
    }
    const rewrite = new cloudfront.Function(this, "SpaRouting", {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(
        `function handler(event) { var r = event.request; if (r.uri.indexOf('/api/') !== 0 && r.uri.lastIndexOf('.') < r.uri.lastIndexOf('/')) r.uri = '/_shell.html'; return r; }`,
      ),
    });
    const headers = new cloudfront.ResponseHeadersPolicy(this, "SecurityHeaders", {
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.NO_REFERRER,
          override: true,
        },
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(365),
          includeSubdomains: true,
          override: true,
        },
        contentSecurityPolicy: {
          contentSecurityPolicy: `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss://${socket.apiId}.execute-api.${this.region}.${this.urlSuffix}; font-src 'self' data:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`,
          override: true,
        },
      },
    });
    const distribution = new cloudfront.Distribution(this, "Distribution", {
      domainNames: props.customDomain ? [props.customDomain.name] : undefined,
      certificate: props.customDomain?.certificate,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: headers,
        functionAssociations: [
          { function: rewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
        ],
      },
      additionalBehaviors: {
        "/api/*": {
          origin: new origins.HttpOrigin(`${http.apiId}.execute-api.${this.region}.amazonaws.com`),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          responseHeadersPolicy: headers,
        },
      },
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
    });
    if (props.customDomain) {
      const zone = route53.HostedZone.fromHostedZoneAttributes(this, "Zone", {
        hostedZoneId: props.customDomain.hostedZoneId,
        zoneName: props.customDomain.name,
      });
      new route53.ARecord(this, "Domain", {
        zone,
        recordName: props.customDomain.name,
        target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution)),
      });
      new route53.AaaaRecord(this, "DomainIpv6", {
        zone,
        recordName: props.customDomain.name,
        target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution)),
      });
    }
    new deployment.BucketDeployment(this, "DeployFrontend", {
      sources: [deployment.Source.asset(resolve("dist/client"))],
      destinationBucket: bucket,
      distribution,
      distributionPaths: ["/*"],
    });
    new CfnOutput(this, "Url", { value: `https://${distribution.distributionDomainName}` });
  }
}
