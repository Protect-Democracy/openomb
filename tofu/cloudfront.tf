###########################
# Cloudfront
###########################

# Following resource was useful in setting up Cloudfront with ALB
# Ref: https://hands-on.cloud/cloudfront-terraform-examples/#h-integrating-cloudfront-with-alb-using-terraform
resource "aws_cloudfront_distribution" "cf_dist" {
  enabled    = true
  aliases    = [var.domain_name]
  web_acl_id = aws_wafv2_web_acl.cloudfront.arn

  origin {
    domain_name = aws_alb.apportionments_app.dns_name
    origin_id   = aws_alb.apportionments_app.dns_name
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "http-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }

    # Required by the ALB listener (alb.tf) so only this distribution, and
    # so only traffic that passed the WAF, reaches the app.
    custom_header {
      name  = "X-Origin-Verify"
      value = random_password.origin_verify.result
    }
  }

  default_cache_behavior {
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD", "OPTIONS"]
    target_origin_id         = aws_alb.apportionments_app.dns_name
    viewer_protocol_policy   = "redirect-to-https"
    cache_policy_id          = aws_cloudfront_cache_policy.apportionments.id
    origin_request_policy_id = aws_cloudfront_origin_request_policy.apportionments.id
    compress                 = true
  }

  logging_config {
    bucket          = "${var.cloudfront_logs_bucket_name}.s3.amazonaws.com"
    include_cookies = false
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
      locations        = []
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate.cert_us_east_1.arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2018"
  }
}

resource "aws_cloudfront_cache_policy" "apportionments" {
  name    = "apportionments-policy"
  comment = "Use cache for all requests, forward all query strings"
  min_ttl = 1

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_gzip   = true
    enable_accept_encoding_brotli = true

    cookies_config {
      cookie_behavior = "whitelist"
      cookies {
        items = ["__Secure-authjs.session-token", "__Secure-authjs.callback-url", "jsEnabled"]
      }
    }
    headers_config {
      header_behavior = "whitelist"
      headers {
        # Sveltekit and Auth.js needs these headers for form actions
        # https://github.com/sveltejs/kit/issues/12812
        # https://svelte.dev/docs/kit/form-actions#Progressive-enhancement-Custom-event-listener
        items = ["Accept", "x-sveltekit-action", "X-Auth-Return-Redirect"]
      }
    }
    query_strings_config {
      query_string_behavior = "all"
    }
  }
}

# Forwards extra viewer headers to the app without adding them to the cache key.
# Anything in the cache policy above is forwarded already.
resource "aws_cloudfront_origin_request_policy" "apportionments" {
  name    = "apportionments-origin-request-policy"
  comment = "Forward viewer User-Agent to the origin"

  headers_config {
    header_behavior = "whitelist"
    headers {
      # Without this, CloudFront sends "Amazon CloudFront" as the User-Agent, so
      # the app and Sentry can't tell crawlers from people.
      items = ["User-Agent"]
    }
  }
  cookies_config {
    cookie_behavior = "none"
  }
  query_strings_config {
    query_string_behavior = "none"
  }
}
