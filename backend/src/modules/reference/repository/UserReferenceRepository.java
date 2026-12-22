package modules.reference.repository;

import java.util.UUID;
import modules.reference.entity.UserReferenceEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserReferenceRepository extends JpaRepository<UserReferenceEntity, UUID> {
}
