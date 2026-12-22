package modules.chat.controller;

import com.wearhouse.backend.config.AuthenticatedUserContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import modules.chat.dto.ChatRoomResponseData;
import modules.chat.dto.CreateChatRoomRequest;
import modules.chat.dto.DataResponse;
import modules.chat.dto.DeleteChatRoomResponseData;
import modules.chat.dto.MessageResponseData;
import modules.chat.dto.PaginatedResponse;
import modules.chat.service.ChatService;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Validated
@RequestMapping("/chat/rooms")
public class ChatRoomController {

    private final ChatService chatService;

    public ChatRoomController(ChatService chatService) {
        this.chatService = chatService;
    }

    @PostMapping
    public DataResponse<ChatRoomResponseData> createChatRoom(
        @Valid @RequestBody CreateChatRoomRequest request,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(chatService.createChatRoom(authenticatedUserId, request));
    }

    @GetMapping
    public PaginatedResponse<ChatRoomResponseData> getChatRooms(
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return chatService.listChatRooms(authenticatedUserId, page, pageSize);
    }

    @GetMapping("/{chatRoomId}")
    public DataResponse<ChatRoomResponseData> getChatRoom(
        @PathVariable UUID chatRoomId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(chatService.getChatRoom(authenticatedUserId, chatRoomId));
    }

    @DeleteMapping("/{chatRoomId}")
    public DataResponse<DeleteChatRoomResponseData> deleteChatRoom(
        @PathVariable UUID chatRoomId,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return new DataResponse<>(chatService.deleteChatRoom(authenticatedUserId, chatRoomId));
    }

    @GetMapping("/{chatRoomId}/messages")
    public PaginatedResponse<MessageResponseData> getMessages(
        @PathVariable UUID chatRoomId,
        @RequestParam(defaultValue = "1") @Min(1) int page,
        @RequestParam(name = "page_size", defaultValue = "20") @Min(1) int pageSize,
        HttpServletRequest httpServletRequest
    ) {
        UUID authenticatedUserId = AuthenticatedUserContext.requireUserId(httpServletRequest);
        return chatService.listMessages(authenticatedUserId, chatRoomId, page, pageSize);
    }
}
