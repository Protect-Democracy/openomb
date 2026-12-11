###########################
# Application Load Balancer
###########################

resource "aws_lb_target_group" "apportionments_app" {
  name        = "apportionments-app"
  port        = 3000
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = aws_vpc.app_vpc.id

  health_check {
    enabled = true
    path    = "/api/v1/health"
  }

  depends_on = [aws_alb.apportionments_app]
}

resource "aws_alb" "apportionments_app" {
  name               = "apportionments-app-lb"
  internal           = false
  load_balancer_type = "application"

  subnets = [
    aws_subnet.public_a.id,
    aws_subnet.public_b.id,
  ]

  security_groups = [
    aws_security_group.alb_from_cloudfront.id,
    aws_security_group.egress_all.id,
  ]

  depends_on = [aws_internet_gateway.igw]
}

# Shared secret that our CloudFront distribution adds to every origin request
# (see cloudfront.tf). The security group only limits the ALB to CloudFront's
# IP ranges, which any AWS customer's distribution also uses; this header
# proves the request came through *our* distribution and its WAF.
resource "random_password" "origin_verify" {
  length  = 48
  special = false
}

resource "aws_alb_listener" "apportionments_app_http" {
  load_balancer_arn = aws_alb.apportionments_app.arn
  port              = "80"
  protocol          = "HTTP"

  # Anything without the origin-verify header did not come through our
  # CloudFront distribution.
  default_action {
    type = "fixed-response"

    fixed_response {
      content_type = "text/plain"
      message_body = "Forbidden"
      status_code  = "403"
    }
  }
}

resource "aws_lb_listener_rule" "apportionments_app_from_cloudfront" {
  listener_arn = aws_alb_listener.apportionments_app_http.arn
  priority     = 1

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.apportionments_app.arn
  }

  condition {
    http_header {
      http_header_name = "X-Origin-Verify"
      values           = [random_password.origin_verify.result]
    }
  }
}

