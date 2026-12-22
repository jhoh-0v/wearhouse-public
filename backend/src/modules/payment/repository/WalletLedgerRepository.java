package modules.payment.repository;

import java.util.UUID;
import modules.payment.entity.WalletLedgerEntryEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WalletLedgerRepository extends JpaRepository<WalletLedgerEntryEntity, UUID> {

    Page<WalletLedgerEntryEntity> findByUserId(UUID userId, Pageable pageable);
}
