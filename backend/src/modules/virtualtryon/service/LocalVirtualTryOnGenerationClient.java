package modules.virtualtryon.service;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import javax.imageio.ImageIO;
import modules.closet.entity.ClothingCategory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
@ConditionalOnProperty(
    name = "wearhouse.virtual-tryon.generation.provider",
    havingValue = "local",
    matchIfMissing = true
)
public class LocalVirtualTryOnGenerationClient implements VirtualTryOnGenerationClient {

    private static final String LOCAL_MEDIA_PREFIX = "/media/local/";
    private static final String API_LOCAL_MEDIA_PREFIX = "/api/media/local/";

    @Override
    public GeneratedPreviewResult generate(VirtualTryOnGenerationInput input) {
        try {
            int width = 640;
            int height = 960;
            BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
            Graphics2D graphics = image.createGraphics();
            configureGraphics(graphics);
            paintStudioBackground(graphics, width, height);
            paintMannequin(graphics, input.mannequinPreset() == null ? null : input.mannequinPreset().description());

            List<VirtualTryOnGenerationInput.ClothingItem> clothingItems = input.clothingItems();
            for (VirtualTryOnGenerationInput.ClothingItem clothingItem : clothingItems) {
                paintGarment(graphics, clothingItem);
            }

            if (input.sourceOutfitItemIds() != null) {
                graphics.setColor(new Color(35, 38, 42, 120));
                graphics.drawRoundRect(82, 92, 476, 776, 28, 28);
            }

            graphics.dispose();

            ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
            ImageIO.write(image, "jpg", outputStream);
            return new GeneratedPreviewResult(
                outputStream.toByteArray(),
                "image/jpeg",
                clothingItems.stream().map(VirtualTryOnGenerationInput.ClothingItem::id).toList()
            );
        } catch (Exception exception) {
            throw new IllegalStateException("Virtual try-on generation failed.", exception);
        }
    }

    private void configureGraphics(Graphics2D graphics) {
        graphics.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
    }

    private void paintStudioBackground(Graphics2D graphics, int width, int height) {
        graphics.setColor(new Color(247, 245, 240));
        graphics.fillRect(0, 0, width, height);
        graphics.setColor(new Color(226, 222, 214));
        graphics.fillRoundRect(104, 830, 432, 32, 32, 32);
    }

    private void paintMannequin(Graphics2D graphics, String description) {
        graphics.setColor(new Color(232, 222, 208));
        graphics.fillOval(268, 68, 104, 104);
        graphics.fillRoundRect(228, 170, 184, 265, 54, 54);
        graphics.fillRoundRect(202, 206, 48, 245, 28, 28);
        graphics.fillRoundRect(390, 206, 48, 245, 28, 28);
        graphics.fillRoundRect(246, 420, 72, 360, 34, 34);
        graphics.fillRoundRect(322, 420, 72, 360, 34, 34);
        graphics.fillRoundRect(222, 772, 120, 34, 26, 26);
        graphics.fillRoundRect(300, 772, 120, 34, 26, 26);

        graphics.setColor(new Color(116, 106, 94));
        graphics.drawRoundRect(228, 170, 184, 265, 54, 54);
        graphics.drawRoundRect(246, 420, 72, 360, 34, 34);
        graphics.drawRoundRect(322, 420, 72, 360, 34, 34);

        if (StringUtils.hasText(description)) {
            graphics.setColor(new Color(72, 72, 72));
            graphics.drawString(description, 70, 900);
        }
    }

    private void paintGarment(Graphics2D graphics, VirtualTryOnGenerationInput.ClothingItem clothingItem) {
        Slot slot = slotFor(clothingItem);
        BufferedImage garmentImage = loadRenderableImage(clothingItem.imageUrl());
        if (garmentImage == null) {
            paintFallbackGarment(graphics, clothingItem, slot);
            return;
        }

        graphics.setColor(new Color(255, 255, 255, 220));
        graphics.fillRoundRect(slot.x() - 8, slot.y() - 8, slot.width() + 16, slot.height() + 16, 20, 20);
        drawContainedImage(graphics, garmentImage, slot);
    }

    private Slot slotFor(VirtualTryOnGenerationInput.ClothingItem clothingItem) {
        ClothingCategory category = clothingItem.category();
        if (category == ClothingCategory.OUTERWEAR) {
            return new Slot(178, 142, 284, 382);
        }
        if (category == ClothingCategory.TOP) {
            return new Slot(205, 176, 230, 260);
        }
        if (category == ClothingCategory.BOTTOM) {
            return new Slot(218, 430, 204, 342);
        }
        if (category == ClothingCategory.DRESS) {
            return new Slot(190, 172, 260, 490);
        }
        if (category == ClothingCategory.BOOTS || isBootLikeFootwear(clothingItem)) {
            return new Slot(204, 676, 232, 178);
        }
        if (category == ClothingCategory.SHOES) {
            return new Slot(194, 750, 252, 104);
        }
        if (category == ClothingCategory.BAG) {
            return new Slot(430, 340, 122, 168);
        }
        if (category == ClothingCategory.ACCESSORY) {
            return new Slot(238, 38, 164, 124);
        }
        return new Slot(190, 170, 260, 420);
    }

    private boolean isBootLikeFootwear(VirtualTryOnGenerationInput.ClothingItem clothingItem) {
        if (clothingItem.category() != ClothingCategory.SHOES || !StringUtils.hasText(clothingItem.title())) {
            return false;
        }
        String title = clothingItem.title().trim().toLowerCase(java.util.Locale.ROOT);
        return title.contains("boot")
            || title.contains("부츠")
            || title.contains("워커");
    }

    private void drawContainedImage(Graphics2D graphics, BufferedImage garmentImage, Slot slot) {
        double scale = Math.min(
            slot.width() / (double) garmentImage.getWidth(),
            slot.height() / (double) garmentImage.getHeight()
        );
        int drawWidth = Math.max(1, (int) Math.round(garmentImage.getWidth() * scale));
        int drawHeight = Math.max(1, (int) Math.round(garmentImage.getHeight() * scale));
        int drawX = slot.x() + (slot.width() - drawWidth) / 2;
        int drawY = slot.y() + (slot.height() - drawHeight) / 2;
        graphics.drawImage(garmentImage, drawX, drawY, drawWidth, drawHeight, null);
    }

    private void paintFallbackGarment(
        Graphics2D graphics,
        VirtualTryOnGenerationInput.ClothingItem clothingItem,
        Slot slot
    ) {
        graphics.setColor(colorFor(clothingItem));
        graphics.fillRoundRect(slot.x(), slot.y(), slot.width(), slot.height(), 24, 24);
        graphics.setColor(new Color(255, 255, 255, 160));
        graphics.drawRoundRect(slot.x() + 8, slot.y() + 8, slot.width() - 16, slot.height() - 16, 18, 18);
    }

    private BufferedImage loadRenderableImage(String imageUrl) {
        try {
            if (!StringUtils.hasText(imageUrl)) {
                return null;
            }

            String trimmedImageUrl = imageUrl.trim();
            if (trimmedImageUrl.startsWith("data:")) {
                return loadDataUrl(trimmedImageUrl);
            }
            if (trimmedImageUrl.startsWith("file:")) {
                return ImageIO.read(Path.of(URI.create(trimmedImageUrl)).toFile());
            }
            if (looksLikeWindowsAbsolutePath(trimmedImageUrl) || trimmedImageUrl.startsWith("\\\\")) {
                return ImageIO.read(Path.of(trimmedImageUrl).toFile());
            }
            if (trimmedImageUrl.startsWith(LOCAL_MEDIA_PREFIX)) {
                return loadLocalMedia(trimmedImageUrl.substring(LOCAL_MEDIA_PREFIX.length()));
            }
            if (trimmedImageUrl.startsWith(API_LOCAL_MEDIA_PREFIX)) {
                return loadLocalMedia(trimmedImageUrl.substring(API_LOCAL_MEDIA_PREFIX.length()));
            }
            return null;
        } catch (Exception exception) {
            return null;
        }
    }

    private BufferedImage loadDataUrl(String imageUrl) throws java.io.IOException {
        int commaIndex = imageUrl.indexOf(',');
        if (commaIndex <= 5 || !imageUrl.substring(5, commaIndex).endsWith(";base64")) {
            return null;
        }

        byte[] content = Base64.getDecoder().decode(imageUrl.substring(commaIndex + 1));
        return ImageIO.read(new ByteArrayInputStream(content));
    }

    private BufferedImage loadLocalMedia(String fileName) throws java.io.IOException {
        if (!StringUtils.hasText(fileName) || fileName.contains("/") || fileName.contains("\\")) {
            return null;
        }

        Path path = Path.of("uploads", "local-media", fileName).toAbsolutePath().normalize();
        if (!Files.exists(path)) {
            return null;
        }
        return ImageIO.read(path.toFile());
    }

    private boolean looksLikeWindowsAbsolutePath(String value) {
        return value.length() >= 3
            && Character.isLetter(value.charAt(0))
            && value.charAt(1) == ':'
            && (value.charAt(2) == '\\' || value.charAt(2) == '/');
    }

    private Color colorFor(VirtualTryOnGenerationInput.ClothingItem clothingItem) {
        Color paletteColor = colorFromName(clothingItem.color());
        if (paletteColor != null) {
            return paletteColor;
        }

        int hash = Math.abs(clothingItem.id().hashCode());
        int red = 80 + (hash % 120);
        int green = 80 + ((hash / 7) % 120);
        int blue = 80 + ((hash / 13) % 120);
        return new Color(red, green, blue);
    }

    private Color colorFromName(String color) {
        if (!StringUtils.hasText(color)) {
            return null;
        }

        String normalizedColor = color.split(",")[0].trim().toLowerCase(java.util.Locale.ROOT);
        return switch (normalizedColor) {
            case "black", "charcoal" -> new Color(36, 36, 38);
            case "white", "ivory" -> new Color(246, 244, 232);
            case "gray", "grey", "silver" -> new Color(164, 166, 168);
            case "navy" -> new Color(35, 52, 96);
            case "blue", "light_blue" -> new Color(72, 122, 210);
            case "brown" -> new Color(128, 80, 42);
            case "beige" -> new Color(202, 180, 138);
            case "khaki", "green", "mint" -> new Color(82, 128, 92);
            case "red", "burgundy", "coral" -> new Color(180, 54, 58);
            case "pink", "light_pink", "rose", "mauve", "peach" -> new Color(222, 126, 158);
            case "yellow", "gold", "orange" -> new Color(226, 168, 44);
            case "purple" -> new Color(126, 72, 192);
            default -> null;
        };
    }

    private record Slot(int x, int y, int width, int height) {
    }
}
