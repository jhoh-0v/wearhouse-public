package modules.closet.dto;

import jakarta.validation.constraints.NotNull;
import java.util.List;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingSeason;

public class CreateClothingItemRequest {

    @NotNull
    private String imageUrl;

    private String title;

    @NotNull
    private ClothingCategory category;

    @NotNull
    private String color;

    private String material;
    private String pattern;

    @NotNull
    private ClothingSeason season;

    @NotNull
    private List<String> styleTags;

    private String brand;

    public String getImageUrl() {
        return imageUrl;
    }

    public void setImageUrl(String imageUrl) {
        this.imageUrl = imageUrl;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public ClothingCategory getCategory() {
        return category;
    }

    public void setCategory(ClothingCategory category) {
        this.category = category;
    }

    public String getColor() {
        return color;
    }

    public void setColor(String color) {
        this.color = color;
    }

    public String getMaterial() {
        return material;
    }

    public void setMaterial(String material) {
        this.material = material;
    }

    public String getPattern() {
        return pattern;
    }

    public void setPattern(String pattern) {
        this.pattern = pattern;
    }

    public ClothingSeason getSeason() {
        return season;
    }

    public void setSeason(ClothingSeason season) {
        this.season = season;
    }

    public List<String> getStyleTags() {
        return styleTags;
    }

    public void setStyleTags(List<String> styleTags) {
        this.styleTags = styleTags;
    }

    public String getBrand() {
        return brand;
    }

    public void setBrand(String brand) {
        this.brand = brand;
    }
}
