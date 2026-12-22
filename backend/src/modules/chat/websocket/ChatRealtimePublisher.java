package modules.chat.websocket;

import modules.chat.dto.MessageResponseData;

public interface ChatRealtimePublisher {

    void publishMessageCreated(MessageResponseData message);
}
