package modules.chat.dto;

public record ChatRealtimeMessageEvent(
    String event,
    MessageResponseData data
) {
    public static ChatRealtimeMessageEvent messageCreated(MessageResponseData data) {
        return new ChatRealtimeMessageEvent("chat_message_created", data);
    }
}
