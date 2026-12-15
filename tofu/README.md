# Apportionments infrastructure

## Requirements

The Apportionments infrastructure uses [OpenTofu](https://opentofu.org), an open source alternative to Terraform.

- [OpenTofu](https://opentofu.org/docs/intro/install/) v1.7.0+
- [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) v2
- A valid AWS profile with proper permissions for updating infrastructure

## Setup

The following is a simple guide to get you started with OpenTofu and the Apportionments project infrastructure.

1. Navigate to the `tofu` directory in the Apportionments project.
2. Log in to the AWS CLI using your profile, e.g. `aws sso login --profile my-apportionments-profile`
3. Set your `AWS_PROFILE` in your shell, e.g. `export AWS_PROFILE=my-apportionments-profile`
4. Set your profile for OpenTofu as well using the `TF_VAR_profile` environment variable, e.g. `export TF_VAR_profile=my-apportionments-profile`
5. Initialize OpenTofu in from the tofu folder: `tofu init`

After running these commands, you should be ready to use OpenTofu regularly. Note, you will need to update your SSO login periodically as the credentials expire after a short time (several hours).

## Usage

OpenTofu is a drop-in replacement for Terraform. Use of Terraform modules should be supported, but when running commands, use the `tofu` command in place of `terraform`.

When making changes to infrastructure files, this project does not currently support automated application of those changes. _You must apply the changes manually from the command line._

Common commands are:

- `tofu fmt` - Automatically format tofu files, e.g. correct white space, etc.
- `tofu validate` – Ensure the syntax of the tofu files is correct before planning or applying.
- `tofu plan` – Create an execution plan from the existing infrastructure and any new changes that are pending.
- `tofu apply` – Apply the pending changes to the infrastructure. _This will result in changes to resources on AWS._

## Traffic protection

All public traffic goes through CloudFront and its WAF (`waf.tf`), which is the only rate limiting for the site, API (`/api/v1/`), and MCP server (`/mcp`); the app itself has none.

- The load balancer only accepts traffic from CloudFront's IP ranges (`sg.tf`), and only requests carrying the secret `X-Origin-Verify` header that our distribution adds (`alb.tf`, `cloudfront.tf`). Anything else gets a `403`.
- Rate-limit blocks return `429` with a `Retry-After` header and a JSON body. See the notes above the rate rules in `waf.tf` for the limits and what each covers.
- If a page starts calling another API route from the browser, add it to `aws_wafv2_regex_pattern_set.api_site_paths` so normal browsing doesn't hit the API limit.

The origin-verify header must reach CloudFront before the load balancer requires it, or the site returns `403` while CloudFront deploys. When first adding it (or changing it), apply in two steps:

1. Apply the CloudFront change first, and wait for the distribution to finish deploying (a few minutes):
   ```bash
   tofu apply -target=random_password.origin_verify -target=aws_cloudfront_distribution.cf_dist
   ```
2. Apply everything else: `tofu apply`.

## MCP server

The beta MCP server (`/mcp`, see `docs/MCP.md`) is off unless `mcp_enabled = true` is set in `terraform.tfvars`.

Its optional access token, for internal testing, comes from the `mcp_config` secret in Secrets Manager. The secret must exist before running `tofu plan`:

1. Create it once, with no token:
   ```bash
   aws secretsmanager create-secret --name mcp_config --secret-string '{}'
   ```
2. To require a token, set it to `{"APPORTIONMENTS_MCP_TOKEN": "<long random value>"}`, then `tofu apply`. Set it back to `{}` and apply again to open the server to everyone.

## State management

Infrastructure managed by OpenTofu is maintained through a state file. As configured for this project, this includes state locking to prevent multiple changes from affecting the state simultaneously. The state file is stored in a bucket on AWS S3. See the [state_mgmt.tf](https://github.com/Protect-Democracy/apportionments/blob/main/tofu/state_mgmt.tf) file for more details about this configuration.

### Unlocking a lock

Sometimes a state lock will get stuck. OpenTofu provides a [force-unlock](https://opentofu.org/docs/v1.6/cli/commands/force-unlock/) command to deal with this condition.
