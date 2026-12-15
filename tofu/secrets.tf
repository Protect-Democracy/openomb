data "aws_secretsmanager_secret" "sentry_config" {
  arn = "arn:aws:secretsmanager:${var.region}:${data.aws_caller_identity.current.account_id}:secret:sentry_config"
}

data "aws_secretsmanager_secret_version" "sentry_config" {
  secret_id = data.aws_secretsmanager_secret.sentry_config.id
}

data "aws_secretsmanager_secret" "mailgun_auth" {
  arn = "arn:aws:secretsmanager:${var.region}:${data.aws_caller_identity.current.account_id}:secret:mailgun_auth"
}

data "aws_secretsmanager_secret_version" "mailgun_auth" {
  secret_id = data.aws_secretsmanager_secret.mailgun_auth.id
}

data "aws_secretsmanager_secret" "auth_secret" {
  arn = "arn:aws:secretsmanager:${var.region}:${data.aws_caller_identity.current.account_id}:secret:auth_secret"
}

data "aws_secretsmanager_secret_version" "auth_secret" {
  secret_id = data.aws_secretsmanager_secret.auth_secret.id
}

# For APPORTIONMENTS_ADMIN_EMAILS environment variable used to control access to the /admin route
data "aws_secretsmanager_secret" "admin_config" {
  arn = "arn:aws:secretsmanager:${var.region}:${data.aws_caller_identity.current.account_id}:secret:admin_config"
}

data "aws_secretsmanager_secret_version" "admin_config" {
  secret_id = data.aws_secretsmanager_secret.admin_config.id
}

# For the optional APPORTIONMENTS_MCP_TOKEN, which limits the MCP server (/mcp)
# to people with the token during internal testing.  The secret must exist;
# use {} for no token.
data "aws_secretsmanager_secret" "mcp_config" {
  arn = "arn:aws:secretsmanager:${var.region}:${data.aws_caller_identity.current.account_id}:secret:mcp_config"
}

data "aws_secretsmanager_secret_version" "mcp_config" {
  secret_id = data.aws_secretsmanager_secret.mcp_config.id
}
