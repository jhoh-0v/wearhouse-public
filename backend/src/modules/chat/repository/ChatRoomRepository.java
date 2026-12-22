package modules.chat.repository;

import java.util.Optional;
import java.util.UUID;
import modules.chat.entity.ChatRoomEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ChatRoomRepository extends JpaRepository<ChatRoomEntity, UUID> {

    Optional<ChatRoomEntity> findByMarketplaceItemIdAndBuyerIdAndSellerId(
        UUID marketplaceItemId,
        UUID buyerId,
        UUID sellerId
    );

    @Query("""
        SELECT chatRoom
        FROM ChatRoomEntity chatRoom
        WHERE chatRoom.buyerId = :userId OR chatRoom.sellerId = :userId
        """)
    Page<ChatRoomEntity> findParticipatingRooms(@Param("userId") UUID userId, Pageable pageable);
}
