import { App, Stack } from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as route53 from "aws-cdk-lib/aws-route53";
import { BingoStack } from "./stack.ts";
import { GitHubStack } from "./github.ts";

const app = new App();
const stage: unknown = app.node.tryGetContext("stage");
if (stage !== "dev" && stage !== "prod") throw new Error("stage must be dev or prod");
const account = process.env.CDK_DEFAULT_ACCOUNT;
if (app.node.tryGetContext("ciSetup") === "true") {
  new GitHubStack(app, "BingoFlamingo-GitHub", { env: { account, region: "eu-west-1" } });
} else {
  const domain: unknown = app.node.tryGetContext("domain");
  const hostedZoneId: unknown = app.node.tryGetContext("hostedZoneId");
  if (
    (domain && !hostedZoneId) ||
    (!domain && hostedZoneId) ||
    (domain && typeof domain !== "string") ||
    (hostedZoneId && typeof hostedZoneId !== "string")
  ) {
    throw new Error("domain and hostedZoneId must both be provided.");
  }
  let customDomain:
    | { name: string; hostedZoneId: string; certificate: acm.ICertificate }
    | undefined;
  if (typeof domain === "string" && typeof hostedZoneId === "string") {
    const stack = new Stack(app, `BingoFlamingo-${stage}-Certificate`, {
      env: { account, region: "us-east-1" },
      crossRegionReferences: true,
    });
    const zone = route53.HostedZone.fromHostedZoneAttributes(stack, "Zone", {
      hostedZoneId,
      zoneName: domain,
    });
    const certificate = new acm.Certificate(stack, "Certificate", {
      domainName: domain,
      validation: acm.CertificateValidation.fromDns(zone),
    });
    customDomain = { name: domain, hostedZoneId, certificate };
  }
  new BingoStack(app, `BingoFlamingo-${stage}`, {
    stage,
    customDomain,
    env: { account, region: "eu-west-1" },
    crossRegionReferences: !!customDomain,
  });
}
