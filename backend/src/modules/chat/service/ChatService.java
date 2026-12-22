package modules.chat.service;

import com.wearhouse.backend.config.ApiException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import modules.chat.dto.ChatRoomResponseData;
import modules.chat.dto.CreateChatRoomRequest;
import modules.chat.dto.DeleteChatRoomResponseData;
import modules.chat.dto.MessageResponseData;
import modules.chat.dto.PaginatedResponse;
import modules.chat.dto.PaginationData;
import modules.chat.dto.SendMessageRequest;
import modules.chat.entity.ChatRoomEntity;
import modules.chat.entity.MessageEntity;
import modules.chat.mapper.ChatRoomMapper;
import modules.chat.mapper.MessageMapper;
import modules.chat.repository.ChatRoomRepository;
import modules.chat.repository.MessageRepository;
import modules.chat.validator.ChatRequestValidator;
import modules.chat.websocket.ChatRealtimePublisher;
import modules.reference.entity.MarketplaceItemReferenceEntity;
import modules.reference.service.ReferenceValidationService;
import org.springframework.dao.DataAccessException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ChatService {

    private static final Logger LOGGER = LoggerFactory.getLogger(ChatService.class);

    private final ChatRoomRepository chatRoomRepository;
    private final MessageRepository messageRepository;
    private final ChatRoomMapper chatRoomMapper;
    private final MessageMapper messageMapper;
    private final ChatRequestValidator chatRequestValidator;
    private final ReferenceValidationService referenceValidationService;
    private final ChatRealtimePublisher chatRealtimePublisher;

    public ChatService(
        ChatRoomRepository chatRoomRepository,
        MessageRepository messageRepository,
        ChatRoomMapper chatRoomMapper,
        MessageMapper messageMapper,
        ChatRequestValidator chatRequestValidator,
        ReferenceValidationService referenceValidationService,
        ChatRealtimePublisher chatRealtimePublisher
    ) {
        this.chatRoomRepository = chatRoomRepository;
        this.messageRepository = messageRepository;
        this.chatRoomMapper = chatRoomMapper;
        this.messageMapper = messageMapper;
        this.chatRequestValidator = chatRequestValidator;
        this.referenceValidationService = referenceValidationService;
        this.chatRealtimePublisher = chatRealtimePublisher;
    }

    public ChatRoomResponseData createChatRoom(UUID authenticatedUserId, CreateChatRoomRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        MarketplaceItemReferenceEntity marketplaceItem = referenceValidationService.requireMarketplaceItem(
            request.getMarketplaceItemId()
        );
        UUID sellerId = marketplaceItem.getSellerUserId();
        chatRequestValidator.validateBuyerAndSeller(authenticatedUserId, sellerId);

        return chatRoomRepository.findByMarketplaceItemIdAndBuyerIdAndSellerId(
                request.getMarketplaceItemId(),
                authenticatedUserId,
                sellerId
            )
            .map(chatRoomMapper::toResponse)
            .orElseGet(() -> {
                ChatRoomEntity entity = chatRoomMapper.toNewEntity(
                    request.getMarketplaceItemId(),
                    authenticatedUserId,
                    sellerId,
                    Instant.now()
                );
                return chatRoomMapper.toResponse(chatRoomRepository.save(entity));
            });
    }

    public PaginatedResponse<ChatRoomResponseData> listChatRooms(UUID authenticatedUserId, int page, int pageSize) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);

        Page<ChatRoomEntity> resultPage = chatRoomRepository.findParticipatingRooms(
            authenticatedUserId,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.DESC, "updatedAt"))
        );

        List<ChatRoomResponseData> items = resultPage.getContent()
            .stream()
            .map(chatRoomMapper::toResponse)
            .toList();

        return new PaginatedResponse<>(
            items,
            new PaginationData(
                resultPage.getNumber() + 1,
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages()
            )
        );
    }

    public ChatRoomResponseData getChatRoom(UUID authenticatedUserId, UUID chatRoomId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        return chatRoomMapper.toResponse(requireParticipantChatRoom(chatRoomId, authenticatedUserId));
    }

    @Transactional
    public DeleteChatRoomResponseData deleteChatRoom(UUID authenticatedUserId, UUID chatRoomId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        ChatRoomEntity chatRoom = requireParticipantChatRoom(chatRoomId, authenticatedUserId);

        messageRepository.deleteByChatRoomId(chatRoomId);
        chatRoomRepository.delete(chatRoom);

        return new DeleteChatRoomResponseData(chatRoomId, true);
    }

    public PaginatedResponse<MessageResponseData> listMessages(
        UUID authenticatedUserId,
        UUID chatRoomId,
        int page,
        int pageSize
    ) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        requireParticipantChatRoom(chatRoomId, authenticatedUserId);

        Page<MessageEntity> resultPage = messageRepository.findByChatRoomId(
            chatRoomId,
            PageRequest.of(page - 1, pageSize, Sort.by(Sort.Direction.ASC, "createdAt"))
        );

        List<MessageResponseData> items = resultPage.getContent()
            .stream()
            .map(messageMapper::toResponse)
            .toList();

        return new PaginatedResponse<>(
            items,
            new PaginationData(
                resultPage.getNumber() + 1,
                resultPage.getSize(),
                resultPage.getTotalElements(),
                resultPage.getTotalPages()
            )
        );
    }

    @Transactional
    public MessageResponseData sendMessage(UUID authenticatedUserId, SendMessageRequest request) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        ChatRoomEntity chatRoom = requireParticipantChatRoom(request.getChatRoomId(), authenticatedUserId);

        Instant createdAt = Instant.now();
        MessageEntity entity = messageMapper.toNewEntity(authenticatedUserId, request, createdAt);
        MessageResponseData response;
        try {
            response = messageMapper.toResponse(messageRepository.save(entity));
            chatRoom.setUpdatedAt(createdAt);
            chatRoomRepository.save(chatRoom);
        } catch (DataAccessException ex) {
            throw new ApiException(
                "MESSAGE_SEND_FAILED",
                "Message could not be sent.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }

        try {
            chatRealtimePublisher.publishMessageCreated(response);
        } catch (RuntimeException exception) {
            LOGGER.warn("Failed to publish realtime chat message event. message_id={}", response.id(), exception);
        }
        return response;
    }

    public void validateChatRoomParticipant(UUID authenticatedUserId, UUID chatRoomId) {
        referenceValidationService.validateAuthenticatedUserExists(authenticatedUserId);
        requireParticipantChatRoom(chatRoomId, authenticatedUserId);
    }

    private ChatRoomEntity requireParticipantChatRoom(UUID chatRoomId, UUID authenticatedUserId) {
        ChatRoomEntity chatRoom = chatRoomRepository.findById(chatRoomId)
            .orElseThrow(() -> new ApiException(
                "CHAT_ROOM_NOT_FOUND",
                "Chat room does not exist.",
                HttpStatus.NOT_FOUND
            ));

        if (!isParticipant(chatRoom, authenticatedUserId)) {
            throw new ApiException(
                "CHAT_ROOM_ACCESS_DENIED",
                "User is not a participant in the chat room.",
                HttpStatus.FORBIDDEN
            );
        }

        return chatRoom;
    }

    private boolean isParticipant(ChatRoomEntity chatRoom, UUID authenticatedUserId) {
        return chatRoom.getBuyerId().equals(authenticatedUserId)
            || chatRoom.getSellerId().equals(authenticatedUserId);
    }
}
