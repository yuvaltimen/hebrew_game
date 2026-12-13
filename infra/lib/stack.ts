import { CfnOutput, Duration, Stack, StackProps } from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as path from "node:path";

export interface EducationAiStackProps extends StackProps {
  anthropicApiKey: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
}

export class EducationAiStack extends Stack {
  constructor(scope: Construct, id: string, props: EducationAiStackProps) {
    super(scope, id, props);

    const repoRoot = path.resolve(__dirname, "..", "..");

    const fn = new lambda.DockerImageFunction(this, "ServerFunction", {
      code: lambda.DockerImageCode.fromImageAsset(repoRoot, {
        file: "Dockerfile",
      }),
      architecture: lambda.Architecture.X86_64,
      memorySize: 1024,
      timeout: Duration.seconds(60),
      logRetention: logs.RetentionDays.ONE_MONTH,
      environment: {
        ANTHROPIC_API_KEY: props.anthropicApiKey,
        SUPABASE_URL: props.supabaseUrl,
        SUPABASE_SERVICE_ROLE_KEY: props.supabaseServiceRoleKey,
      },
    });

    const url = fn.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: {
        allowedOrigins: ["*"],
        allowedMethods: [lambda.HttpMethod.ALL],
        allowedHeaders: ["*"],
      },
    });

    new CfnOutput(this, "FunctionUrl", {
      value: url.url,
      description: "Public URL for the Lambda function",
    });
  }
}
