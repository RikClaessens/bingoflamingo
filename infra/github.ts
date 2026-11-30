import { Stack, CfnOutput, type StackProps } from "aws-cdk-lib";
import type { Construct } from "constructs";
import * as iam from "aws-cdk-lib/aws-iam";

export class GitHubStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, props);
    const provider = iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(
      this,
      "Provider",
      `arn:${this.partition}:iam::${this.account}:oidc-provider/token.actions.githubusercontent.com`,
    );
    for (const stage of ["dev", "prod"]) {
      const role = new iam.Role(this, `Role-${stage}`, {
        roleName: `BingoFlamingo-GitHub-${stage}`,
        assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
          StringEquals: {
            "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
            "token.actions.githubusercontent.com:sub": `repo:RikClaessens@1387393/bingoflamingo@1476758503:environment:${stage}`,
          },
        }),
      });
      role.addToPolicy(
        new iam.PolicyStatement({
          actions: ["sts:AssumeRole"],
          resources: [
            `arn:${this.partition}:iam::${this.account}:role/cdk-hnb659fds-*-role-${this.account}-eu-west-1`,
            `arn:${this.partition}:iam::${this.account}:role/cdk-hnb659fds-*-role-${this.account}-us-east-1`,
          ],
        }),
      );
      new CfnOutput(this, `RoleArn-${stage}`, { value: role.roleArn });
    }
  }
}
