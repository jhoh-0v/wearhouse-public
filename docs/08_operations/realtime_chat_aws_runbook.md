# Realtime Chat AWS Runbook

## Document Purpose

This runbook defines the AWS deployment path required for WebSocket-backed
realtime chat.

Canonical chat behavior remains defined by:

- `docs/canonical/api_contract.md`
- `docs/canonical/service_spec.md`
- `docs/canonical/canonical_data_schema.md`
- `docs/07_features/chat_feature.md`

This runbook covers only deployment and verification.

---

# Required AWS Topology

Realtime chat must use:

- Application Load Balancer
- ECS Fargate backend tasks
- Amazon ElastiCache Redis pub/sub
- Amazon RDS PostgreSQL
- Amazon S3
- AWS Secrets Manager
- Amazon ECR

App Runner is not the realtime chat runtime target because the chat feature
requires long-lived WebSocket connections.

---

# Backend Runtime Rules

The backend must run with:

```text
SERVER_SERVLET_CONTEXT_PATH=/api
CHAT_REALTIME_BACKPLANE=redis
REDIS_HOST=<elasticache-primary-endpoint>
REDIS_PORT=6379
REDIS_SSL_ENABLED=false
```

For local development and single-process tests, the backend may omit these
variables and use the default local realtime backplane.

Redis is a transient delivery backplane only. PostgreSQL remains the canonical
storage location for `ChatRoom` and `Message`.

---

# Deployment Assets

The repository includes:

```text
infrastructure/aws/cloudformation/realtime-chat-ecs-staging.yml
scripts/deploy_tokyo_staging_realtime_ecs.ps1
scripts/smoke_realtime_chat_websocket.ps1
```

The CloudFormation template creates:

- ALB security group
- ECS task security group
- Redis security group
- ElastiCache Redis replication group
- ECS cluster
- ECS task definition
- ECS service
- ALB target group and listeners
- IAM execution and task roles
- CloudWatch log group

The Application Load Balancer must set an idle timeout long enough for chat
sessions. The staging template sets `idle_timeout.timeout_seconds` to `3600`.
Mobile clients still reconnect and use short polling fallback while reconnecting.

---

# Required Inputs

Before running the deploy script, prepare:

- AWS CLI login for the target AWS account
- Docker runtime
- ECR repository `wearhouse-backend-staging`
- existing staging RDS and RDS security group
- existing staging Secrets Manager values under `wearhouse/staging/`
- ACM certificate in `ap-northeast-1`
- public DNS name for the realtime backend, such as `api-staging.wearhouse.example`

The DNS name must point to the ALB DNS output after deployment.

---

# Dry Run

From the repository root:

```powershell
.\scripts\deploy_tokyo_staging_realtime_ecs.ps1 `
  -BackendPublicDomainName "api-staging.wearhouse.example" `
  -CertificateArn "arn:aws:acm:ap-northeast-1:<account-id>:certificate/<certificate-id>"
```

This prints the discovered AWS parameters and the CloudFormation deploy command.

---

# Apply

After confirming the dry run:

```powershell
.\scripts\deploy_tokyo_staging_realtime_ecs.ps1 `
  -BackendPublicDomainName "api-staging.wearhouse.example" `
  -CertificateArn "arn:aws:acm:ap-northeast-1:<account-id>:certificate/<certificate-id>" `
  -Apply
```

The script builds the backend image, pushes it to ECR, and deploys the
CloudFormation stack. If `-ImageTag` is omitted, the script generates a unique
`<git-sha>-rt-<utc-timestamp>` image tag because the staging ECR repository uses
immutable tags.

---

# Mobile Configuration

For Expo tunnel, preview, or production builds that validate realtime chat:

```text
EXPO_PUBLIC_API_BASE_URL=https://api-staging.wearhouse.example/api
```

The mobile client derives:

```text
wss://api-staging.wearhouse.example/api/ws/chat
```

Do not use the legacy App Runner URL for realtime chat validation.

---

# Verification

Run:

```powershell
.\scripts\smoke_realtime_chat_websocket.ps1 `
  -BaseUrl "https://api-staging.wearhouse.example/api"
```

The smoke creates two users, creates a marketplace listing and chat room,
connects both users through WebSocket, sends a canonical REST chat message, and
verifies both WebSocket sessions receive `chat_message_created`. It creates the
seller clothing item through structured `POST /closet/items` metadata so the
realtime smoke does not depend on image upload, S3 object writes, or AI clothing
analysis.

Realtime chat is not release-ready until this smoke passes against the deployed
ALB-backed backend URL.

After the smoke passes, verify an Expo tunnel session on two physical devices
with the same `EXPO_PUBLIC_API_BASE_URL`. The expected mobile behavior is:

- both devices load the same chat room
- each device opens `wss://<backend-host>/api/ws/chat`
- a message sent from one device appears on the other device without manual refresh
- if the WebSocket reconnects, polling fallback prevents message loss until the
  socket reconnects

---

# Rollback

If realtime chat deployment fails:

1. Keep the existing App Runner service for non-WebSocket HTTP fallback only.
2. Do not claim realtime chat support in Expo builds using the App Runner URL.
3. Roll back DNS to the last known-good backend host if the ALB stack was already
   attached to the public backend domain.
4. Review ECS task logs, ALB target health, RDS security-group ingress, and Redis
   connectivity before retrying.

---

# Operational Checks

Monitor:

- ALB target health
- ECS desired versus running task count
- ECS task CPU and memory
- backend logs for realtime publish failures
- ElastiCache Redis CPU, current connections, and evictions
- RDS connection count
- chat WebSocket smoke result after each backend deployment

---

# 2026-06-06 Staging Deployment Evidence

Realtime chat staging was deployed and verified on AWS.

Deployed values:

- AWS account: `000000000000`
- Region: `ap-northeast-1`
- Public API base URL: `https://api.wearhouse.example.invalid/api`
- Public WebSocket URL: `wss://api.wearhouse.example.invalid/api/ws/chat`
- CloudFormation stack: `wearhouse-staging-realtime-chat`
- ECS cluster: `wearhouse-staging-realtime-backend`
- ECS service: `wearhouse-staging-backend-realtime`
- Backend image: `000000000000.dkr.ecr.ap-northeast-1.amazonaws.com/wearhouse-backend-staging:fb32617-rt-20260605190037`
- ALB DNS name: `loadbalancer.staging.example.invalid`
- Redis endpoint: `redis.staging.example.invalid`
- ACM certificate: `arn:aws:acm:ap-northeast-1:000000000000:certificate/00000000-0000-4000-8000-000000000002`

AWS validation evidence:

- CloudFormation template validation passed through AWS API.
- CloudFormation stack deployed successfully.
- Route53 `api.wearhouse.example.invalid` CNAME points to the ALB DNS name.
- ECS service status is `ACTIVE`.
- ECS desired count is `2`.
- ECS running count is `2`.
- ALB target group has two healthy targets.

Realtime smoke evidence:

```json
{
  "base_url": "https://api.wearhouse.example.invalid/api",
  "seller_user_id": "83e89e8d-deff-42dc-b130-0d3c10a0ec48",
  "buyer_user_id": "ef47edd6-0eb8-4e05-a21f-eddf20c585b9",
  "marketplace_item_id": "1bd1ae33-bf0b-4300-84a1-81e1eb76f585",
  "chat_room_id": "6105114e-0c0d-49ee-b7c9-397358f99b26",
  "message_id": "2da68854-6b2f-49b2-934e-f22b6bdddaf9",
  "seller_realtime_event": "chat_message_created",
  "buyer_realtime_event": "chat_message_created",
  "result": "ok"
}
```

Mobile staging commands now default to:

```text
EXPO_PUBLIC_API_BASE_URL=https://api.wearhouse.example.invalid/api
```

---

# 2026-06-06 Follow-up Realtime Chat Deployment Evidence

Follow-up staging deployment completed after chat recency and mobile realtime
smoothness fixes.

Deployed values:

- Backend image: `000000000000.dkr.ecr.ap-northeast-1.amazonaws.com/wearhouse-backend-staging:fb32617-rt-20260606051009`
- Public API base URL: `https://api.wearhouse.example.invalid/api`
- Public WebSocket URL: `wss://api.wearhouse.example.invalid/api/ws/chat`
- ECS service status: `ACTIVE`
- ECS desired count: `2`
- ECS running count: `2`
- ECS pending count: `0`
- ECS rollout state: `COMPLETED`
- ALB target health after deployment: two healthy backend targets; one previous
  target was still draining through normal deregistration.

Realtime smoke evidence:

```json
{
  "base_url": "https://api.wearhouse.example.invalid/api",
  "chat_room_id": "f0365f1c-7268-4f0c-8352-a3bac05ca958",
  "message_id": "5d8ba5c4-a481-4bf3-9a5a-229b86d10a1a",
  "rest_post_ms": 348,
  "seller_event_after_post_ms": 38,
  "buyer_event_after_seller_receive_start_ms": 39,
  "last_event_after_send_start_ms": 387,
  "seller_realtime_event": "chat_message_created",
  "buyer_realtime_event": "chat_message_created",
  "result": "ok"
}
```

REST recency verification evidence:

```json
{
  "result": "ok",
  "chat_room_id": "5b5b256c-b497-429b-94e4-56f0b78a3cf9",
  "before_updated_at": "2026-06-06T05:22:48.357271Z",
  "message_created_at": "2026-06-06T05:22:48.501689006Z",
  "after_updated_at": "2026-06-06T05:22:48.501689Z",
  "first_room_id": "5b5b256c-b497-429b-94e4-56f0b78a3cf9"
}
```
