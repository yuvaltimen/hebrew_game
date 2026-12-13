#!/usr/bin/env node
import { App } from "aws-cdk-lib";
import { EducationAiStack } from "../lib/stack";

const app = new App();

new EducationAiStack(app, "EducationAiStack", {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? "us-east-1",
  },
  anthropicApiKey: requireEnv("ANTHROPIC_API_KEY"),
  supabaseUrl: requireEnv("SUPABASE_URL"),
  supabaseServiceRoleKey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
});

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}
