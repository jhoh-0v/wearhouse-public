package modules.chat.repository;

import java.util.UUID;
import modules.chat.entity.MessageEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MessageRepository extends JpaRepository<MessageEntity, UUID> {

    Page<MessageEntity> findByChatRoomId(UUID chatRoomId, Pageable pageable);

    void deleteByChatRoomId(UUID chatRoomId);
}
