package modules.chat.validator;

import com.wearhouse.backend.config.ApiException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class ChatRequestValidator {

    public void validateBuyerAndSeller(UUID buyerId, UUID sellerId) {
        if (buyerId.equals(sellerId)) {
            throw new ApiException(
                "INVALID_REQUEST",
                "Buyer and seller must be different users.",
                HttpStatus.BAD_REQUEST
            );
        }
    }
}
