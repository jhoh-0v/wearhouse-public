package modules.closet.service;

import java.util.List;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;

public record ClothingAnalysisResult(
    ClothingCategory category,
    String color,
    String material,
    String pattern,
    ClothingSeason season,
    List<String> styleTags,
    String brand
) {
}
