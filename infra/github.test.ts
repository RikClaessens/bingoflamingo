import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { expect, it } from "vitest";
import { GitHubStack } from "./github";

it.each(["dev", "prod"])("trusts only the immutable repository subject for %s", (stage) => {
  const stack = new GitHubStack(new App(), "Test", {
    env: { account: "963910217851", region: "eu-west-1" },
  });
  const roles = Template.fromStack(stack).findResources("AWS::IAM::Role", {
    Properties: { RoleName: `BingoFlamingo-GitHub-${stage}` },
  });
  expect(Object.values(roles)).toHaveLength(1);
  expect(Object.values(roles)[0].Properties.AssumeRolePolicyDocument.Statement).toEqual([
    {
      Action: "sts:AssumeRoleWithWebIdentity",
      Effect: "Allow",
      Principal: {
        Federated: {
          "Fn::Join": [
            "",
            [
              "arn:",
              { Ref: "AWS::Partition" },
              ":iam::963910217851:oidc-provider/token.actions.githubusercontent.com",
            ],
          ],
        },
      },
      Condition: {
        StringEquals: {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": `repo:RikClaessens@1387393/bingoflamingo@1476758503:environment:${stage}`,
        },
      },
    },
  ]);
});
