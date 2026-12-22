package modules.reference.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import modules.closet.entity.ClothingCategory;
import modules.closet.entity.ClothingCategoryConverter;
import modules.closet.entity.ClothingSeason;
import modules.closet.entity.ClothingSeasonConverter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "clothing_items")
public class ClothingItemReferenceEntity {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "title")
    private String title;

    @Column(name = "image_url", nullable = false)
    private String imageUrl;

    @Convert(converter = ClothingCategoryConverter.class)
    @Column(name = "category", nullable = false)
    private ClothingCategory category;

    @Column(name = "color", nullable = false)
    private String color;

    @Column(name = "material")
    private String material;

    @Column(name = "pattern")
    private String pattern;

    @Convert(converter = ClothingSeasonConverter.class)
    @Column(name = "season", nullable = false)
    private ClothingSeason season;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "style_tags", nullable = false, columnDefinition = "text[]")
    private String[] styleTags;

    @Column(name = "brand")
    private String brand;

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID getUserId() {
        return userId;
    }

    public void setUserId(UUID userId) {
        this.userId = userId;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getImageUrl() {
        return imageUrl;
    }

    public void setImageUrl(String imageUrl) {
        this.imageUrl = imageUrl;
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

    public String[] getStyleTags() {
        return styleTags;
    }

    public void setStyleTags(String[] styleTags) {
        this.styleTags = styleTags;
    }

    public String getBrand() {
        return brand;
    }

    public void setBrand(String brand) {
        this.brand = brand;
    }
}
