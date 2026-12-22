package com.wearhouse.backend.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "wearhouse.chat.realtime")
public class ChatRealtimeProperties {

    private String backplane = "local";
    private String redisChannel = "wearhouse.chat.realtime.messages";

    public String getBackplane() {
        return backplane;
    }

    public void setBackplane(String backplane) {
        this.backplane = backplane;
    }

    public String getRedisChannel() {
        return redisChannel;
    }

    public void setRedisChannel(String redisChannel) {
        this.redisChannel = redisChannel;
    }
}
