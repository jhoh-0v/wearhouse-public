# Monitoring

## Document Purpose

This document defines the monitoring strategy used in the WearHouse platform.

Monitoring ensures that system services remain reliable, performant, and available.

Monitoring systems collect metrics, detect anomalies, and trigger alerts when system behavior deviates from expected conditions.

This document defines:

- system monitoring scope
- key system metrics
- alerting policies
- service-level objectives
- monitoring workflows

Logging rules are defined in:

docs/08_operations/logging_strategy.md

Incident response procedures are defined in:

docs/08_operations/incident_response.md

---

# Monitoring Objectives

The monitoring system must provide visibility into system health and performance.

Primary objectives include:

- detect system failures quickly
- monitor system performance trends
- identify capacity bottlenecks
- detect abnormal system behavior
- support incident response investigations

Monitoring must allow operators to detect problems before they significantly affect users.

---

# Monitoring Scope

The monitoring system tracks the following major components.

Core components:

- Backend API Service
- AI Service
- Database Infrastructure
- Object Storage
- Network Infrastructure

Supporting components:

- background job workers
- caching systems
- load balancers

Each component produces metrics that must be monitored.

---

# Service-Level Objectives (SLO)

Service-Level Objectives define the reliability targets of the platform.

SLOs help determine when alerts should be triggered.

Example SLO targets:

API availability:

```
≥ 99.9%
```

API latency:

```
p95 response time < 500 ms
```

AI inference latency:

```
p95 inference time < 2 seconds
```

Error rate:

```
< 1% of requests
```

Storage upload success rate:

```
≥ 99.5%
```

SLO violations should trigger operational investigation.

---

# Service-Level Indicators (SLI)

SLIs are measurable indicators used to evaluate system health.

Examples include:

API availability rate  
API request latency  
AI inference latency  
database query latency  
storage upload success rate  

SLIs are derived from monitoring metrics.

---

# Backend API Monitoring

Backend API services must monitor the following metrics.

## API Performance Metrics

Key metrics include:

- request rate
- response latency
- error rate

Examples:

```
requests_per_second
p95_latency_ms
http_5xx_rate
```

These metrics detect performance degradation and service failures.

---

## API Availability Metrics

Availability monitoring must track:

```
service_health_checks
successful_request_ratio
```

Health checks must run periodically to ensure service availability.

---

# AI Service Monitoring

AI services require specialized monitoring.

Key metrics include:

## Inference Latency

```
average_inference_latency
p95_inference_latency
```

High inference latency may indicate GPU saturation or model issues.

---

## Inference Error Rate

```
inference_failure_rate
invalid_input_rate
```

These metrics detect model instability or input validation failures.

---

## GPU Resource Usage

Important metrics include:

```
gpu_utilization
gpu_memory_usage
```

These metrics help determine when AI infrastructure must scale.

---

## AI Queue Monitoring

When AI workloads are queued, queue health must be monitored.

Example metrics:

```
queue_length
queue_wait_time
worker_utilization
```

Queue backlogs may indicate insufficient worker capacity.

---

# Database Monitoring

Database infrastructure must monitor several key metrics.

## Query Performance

Important metrics include:

```
average_query_latency
slow_query_count
```

Slow queries may indicate missing indexes or inefficient queries.

---

## Connection Metrics

Example metrics:

```
active_connections
connection_pool_usage
connection_failures
```

Connection exhaustion can cause API failures.

---

## Storage Capacity

Database storage usage must be monitored.

Example metrics:

```
disk_usage_percentage
available_storage
```

Low storage capacity may cause system instability.

---

# Object Storage Monitoring

Object storage systems must monitor:

```
upload_success_rate
download_latency
storage_capacity
```

Media storage failures may break key user workflows such as closet uploads or community posts.

---

# Infrastructure Monitoring

Infrastructure metrics include:

## CPU Usage

```
cpu_utilization
```

High CPU usage may indicate scaling requirements.

---

## Memory Usage

```
memory_utilization
```

Memory pressure may cause service instability.

---

## Network Metrics

```
network_latency
network_throughput
packet_loss
```

Network problems may cause cascading service failures.

---

# Alert Severity Levels

Monitoring alerts must be categorized by severity.

## Warning

Indicates early signs of abnormal behavior.

Examples:

- moderate latency increase
- elevated CPU usage
- small error rate increase

Warnings should trigger investigation but may not require immediate action.

---

## Critical

Indicates service degradation that requires immediate attention.

Examples:

- API error rate above threshold
- service health check failures
- database connection failures
- AI inference service unavailable

Critical alerts must trigger immediate response.

---

# Alert Threshold Examples

Example alert thresholds:

API error rate:

```
> 5% for 5 minutes
```

CPU utilization:

```
> 90% for 10 minutes
```

AI inference latency:

```
p95 > 3 seconds
```

Database connection failures:

```
> 20 failures per minute
```

Alert thresholds should be tuned using historical monitoring data.

---

# Monitoring Dashboards

Monitoring dashboards provide a centralized view of system health.

Dashboards should include:

- API request rate
- API latency distribution
- error rates
- AI inference metrics
- database query performance
- infrastructure resource usage

Dashboards should allow operators to identify anomalies quickly.

---

# Monitoring Workflow

Typical monitoring workflow:

```
system metrics generated
      ↓
metrics collected by monitoring system
      ↓
metrics visualized in dashboards
      ↓
alerts triggered when thresholds exceeded
      ↓
incident investigation begins
```

Monitoring systems provide early detection of system issues.

---

# Monitoring and Incident Response

When alerts are triggered, the incident response process begins.

Incident handling procedures are defined in:

docs/08_operations/incident_response.md

Monitoring systems must provide sufficient diagnostic information to support incident investigation.

---

# 2026-04-09 Staging Alert Baseline

The following baseline defines the minimum alerting policy for the current release candidate staging environment.

## Alert Channel

- primary notification channel
  - Discord `#운영-알림`
- delivery path
  - CloudWatch alarm notification sent to SNS
  - Lambda receives the SNS event and forwards it to the Discord webhook

## Critical

Critical alerts require immediate response when the condition persists for 5 minutes or longer.

Critical conditions:

- App Runner service health failure detected through service status event or runtime health check failure
- database connection failure is observed continuously
- App Runner `5xxStatusResponses` exceeds the staging threshold

Critical response baseline:

- assigned operator checks CloudWatch logs immediately
- determine whether the issue is runtime, database, or dependency failure
- redeploy or roll back App Runner if needed

## Warning

Warning alerts require review within 24 hours when the condition persists for 10 minutes or longer.

Warning conditions:

- App Runner CPU or memory utilization remains at 80% or higher
- RDS `FreeStorageSpace` drops below the staging threshold
- major API average response time remains above 2 seconds

Warning response baseline:

- share the issue in the next daily scrum
- decide whether optimization or resource scaling is required

## Initial CloudWatch Alarm Mapping For Current Staging

The current staging environment may start with the following concrete alarm mappings.

Critical:

- App Runner unavailable
  - do not use `ActiveInstances < 1` as the primary outage signal because idle services can report zero active request-processing instances
  - use App Runner service status event or runtime health check failure as the outage trigger
- App Runner `5xxStatusResponses`
  - trigger when 10 or more responses are observed within 5 minutes
- RDS connectivity failure
  - trigger from repeated database connection failure logs or a backend health failure signal that indicates database dependency failure

Warning:

- App Runner `CPUUtilization`
  - trigger when average utilization exceeds 80% for 10 minutes
- RDS `FreeStorageSpace`
  - trigger when available storage falls below the staging threshold such as 4 GB
- API latency
  - start with average response time above 2 seconds for 10 minutes
  - migrate to `p95` latency when sufficient staging traffic history is available

---

# Observability Principles

The WearHouse monitoring system must follow key observability principles.

- system health must be continuously observable
- alerts must be actionable
- monitoring must detect issues early
- monitoring data must support root cause analysis

Monitoring should focus on meaningful operational signals.

---

# Future Monitoring Improvements

Future monitoring improvements may include:

- anomaly detection systems
- predictive capacity alerts
- automated incident classification
- automated scaling triggers

Advanced monitoring improves operational resilience.

---

# Summary

The WearHouse monitoring strategy provides operational visibility into system health and performance.

Key principles include:

- monitoring core services and infrastructure
- defining service-level objectives
- tracking service-level indicators
- triggering alerts for abnormal behavior
- integrating monitoring with incident response

These practices help maintain system reliability and support effective operations.
