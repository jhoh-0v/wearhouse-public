import json
import os
import urllib3


http = urllib3.PoolManager()


def _parse_alarm_message(raw_message: str):
    try:
        parsed = json.loads(raw_message)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    return {"raw_message": raw_message}


def _build_discord_payload(message: dict):
    alarm_name = message.get("AlarmName", "WearHouse Alarm")
    new_state = message.get("NewStateValue", "UNKNOWN")
    reason = message.get("NewStateReason", "No reason provided.")
    region = message.get("Region", "unknown-region")
    account_id = message.get("AWSAccountId", "unknown-account")

    trigger = message.get("Trigger", {})
    namespace = trigger.get("Namespace", "n/a")
    metric_name = trigger.get("MetricName", "n/a")

    subject = f"[{new_state}] {alarm_name}"
    body_lines = [
        f"Alarm: {alarm_name}",
        f"State: {new_state}",
        f"Region: {region}",
        f"Account: {account_id}",
        f"Metric: {namespace}/{metric_name}",
        "",
        "Reason:",
        reason,
    ]

    return {
        "username": "WearHouse Alerts",
        "content": f"**{subject}**\n```{chr(10).join(body_lines)}```",
    }


def _post_to_discord(payload: dict):
    webhook_url = os.environ["DISCORD_WEBHOOK_URL"]
    response = http.request(
        "POST",
        webhook_url,
        body=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )

    if response.status >= 300:
        raise RuntimeError(
            f"Discord webhook request failed with status {response.status}: "
            f"{response.data.decode('utf-8', errors='replace')}"
        )


def handler(event, context):
    records = event.get("Records", [])
    if not records:
        raise ValueError("SNS event does not contain any records.")

    for record in records:
        sns = record.get("Sns", {})
        message = _parse_alarm_message(sns.get("Message", ""))
        payload = _build_discord_payload(message)
        _post_to_discord(payload)

    return {"statusCode": 200, "recordCount": len(records)}
