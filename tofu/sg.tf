# AWS-managed list of the IP ranges CloudFront uses to reach origins.
data "aws_ec2_managed_prefix_list" "cloudfront_origin_facing" {
  name = "com.amazonaws.global.cloudfront.origin-facing"
}

# Only CloudFront may reach the load balancer, so all traffic passes through
# the WAF (rate limits, managed rules). Previously the ALB accepted HTTP and
# HTTPS from anywhere, which let anyone with its DNS name bypass the WAF.
# The prefix list counts as ~55 rules against the security group rule quota
# (default 60), so it gets a group of its own. See also the X-Origin-Verify
# listener rule in alb.tf, which blocks other CloudFront distributions.
resource "aws_security_group" "alb_from_cloudfront" {
  name        = "alb-from-cloudfront"
  description = "HTTP from CloudFront origin-facing servers only"
  vpc_id      = aws_vpc.app_vpc.id

  ingress {
    from_port       = 80
    to_port         = 80
    protocol        = "TCP"
    prefix_list_ids = [data.aws_ec2_managed_prefix_list.cloudfront_origin_facing.id]
  }

  tags = {
    "Project" = "apportionments"
  }
}

resource "aws_security_group" "egress_all" {
  name        = "egress-all"
  description = "Allow all outbound traffic"
  vpc_id      = aws_vpc.app_vpc.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    "Project" = "apportionments"
  }
}

resource "aws_security_group" "ingress_app" {
  name        = "ingress-app"
  description = "Allow ingress to web app"
  vpc_id      = aws_vpc.app_vpc.id

  ingress {
    from_port = 3000
    to_port   = 3000
    protocol  = "TCP"
    #cidr_blocks = [var.private_a_cidr_block, var.private_b_cidr_block]
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    "Project" = "apportionments"
  }
}

# Security group rule for accessing the Aurora RDS database
# Allows access on port 5432 for traffic coming from the private subnet blocks
resource "aws_security_group" "database" {
  name        = "database"
  description = "Allow ingress to database"
  vpc_id      = aws_vpc.app_vpc.id

  ingress {
    from_port   = 5432
    to_port     = 5432
    protocol    = "TCP"
    cidr_blocks = [var.private_a_cidr_block, var.private_b_cidr_block]
  }

  tags = {
    "Project" = "apportionments"
  }
}
