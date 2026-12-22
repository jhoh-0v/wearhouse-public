package modules.closet.service;

import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;
import org.springframework.web.multipart.MultipartFile;

public interface ClothingAnalysisPipeline {

    ClothingAnalysisResult analyze(
        String stableImageUrl,
        MultipartFile image,
        ClothingCategory requestedCategory,
        ClothingSeason requestedSeason
    );
}
