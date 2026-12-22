package modules.outfit.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.wearhouse.backend.config.ApiException;
import java.util.Optional;
import java.util.UUID;
import modules.outfit.dto.DeleteOutfitResponse;
import modules.outfit.entity.OutfitEntity;
import modules.outfit.mapper.OutfitMapper;
import modules.outfit.repository.OutfitRepository;
import modules.reference.service.ReferenceValidationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.junit.jupiter.api.extension.ExtendWith;

@ExtendWith(MockitoExtension.class)
class OutfitServiceTest {

    @Mock
    private OutfitRepository outfitRepository;

    @Mock
    private OutfitMapper outfitMapper;

    @Mock
    private ReferenceValidationService referenceValidationService;

    private OutfitService outfitService;

    @BeforeEach
    void setUp() {
        outfitService = new OutfitService(outfitRepository, outfitMapper, referenceValidationService);
    }

    @Test
    void deleteOutfitDeletesOwnedOutfitWhenNoBlockingReferencesExist() {
        UUID userId = UUID.randomUUID();
        UUID outfitId = UUID.randomUUID();
        OutfitEntity outfit = outfit(userId, outfitId);

        when(outfitRepository.findById(outfitId)).thenReturn(Optional.of(outfit));
        when(referenceValidationService.findBlockingOutfitReferences(outfitId))
            .thenReturn(new ReferenceValidationService.OutfitReferenceBlockers(false, false));

        DeleteOutfitResponse response = outfitService.deleteOutfit(userId, outfitId);

        assertThat(response.deleted()).isTrue();
        assertThat(response.id()).isEqualTo(outfitId);
        verify(outfitRepository).delete(outfit);
    }

    @Test
    void deleteOutfitRejectsOutfitWithBlockingReferences() {
        UUID userId = UUID.randomUUID();
        UUID outfitId = UUID.randomUUID();
        OutfitEntity outfit = outfit(userId, outfitId);

        when(outfitRepository.findById(outfitId)).thenReturn(Optional.of(outfit));
        when(referenceValidationService.findBlockingOutfitReferences(outfitId))
            .thenReturn(new ReferenceValidationService.OutfitReferenceBlockers(true, false));

        assertThatThrownBy(() -> outfitService.deleteOutfit(userId, outfitId))
            .isInstanceOf(ApiException.class)
            .extracting("errorCode")
            .isEqualTo("OUTFIT_IN_USE");
        verify(outfitRepository, never()).delete(outfit);
    }

    @Test
    void deleteOutfitRejectsOutfitOwnedByAnotherUser() {
        UUID userId = UUID.randomUUID();
        UUID outfitId = UUID.randomUUID();
        OutfitEntity outfit = outfit(UUID.randomUUID(), outfitId);

        when(outfitRepository.findById(outfitId)).thenReturn(Optional.of(outfit));

        assertThatThrownBy(() -> outfitService.deleteOutfit(userId, outfitId))
            .isInstanceOf(ApiException.class)
            .extracting("errorCode")
            .isEqualTo("OUTFIT_ACCESS_DENIED");
        verify(outfitRepository, never()).delete(outfit);
    }

    private OutfitEntity outfit(UUID userId, UUID outfitId) {
        OutfitEntity outfit = new OutfitEntity();
        outfit.setId(outfitId);
        outfit.setUserId(userId);
        return outfit;
    }
}
