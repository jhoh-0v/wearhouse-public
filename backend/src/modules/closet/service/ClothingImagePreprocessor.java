package modules.closet.service;

import java.awt.Graphics2D;
import java.awt.Rectangle;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import javax.imageio.ImageIO;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

@Component
public class ClothingImagePreprocessor {

    private static final int DETECTION_MAX_DIMENSION = 480;
    private static final double DARK_ROW_THRESHOLD = 35.0d;
    private static final double DARK_ROW_FRACTION_THRESHOLD = 0.72d;
    private static final double BACKGROUND_DISTANCE_THRESHOLD = 38.0d;
    private static final double MIN_CROP_AREA_RATIO = 0.08d;

    public MultipartFile preprocess(MultipartFile image) {
        try {
            byte[] originalContent = image.getBytes();
            BufferedImage originalImage = ImageIO.read(new ByteArrayInputStream(originalContent));
            if (originalImage == null) {
                return image;
            }

            Rectangle cropBounds = detectCropBounds(originalImage);
            if (!isMeaningfulCrop(originalImage, cropBounds)) {
                return image;
            }

            BufferedImage croppedImage = copyCrop(originalImage, cropBounds);
            byte[] croppedContent = encodeJpeg(croppedImage);
            if (croppedContent.length == 0 || croppedContent.length >= originalContent.length && nearlyFullFrame(originalImage, cropBounds)) {
                return image;
            }

            return new ProcessedMultipartFile(
                image.getName(),
                image.getOriginalFilename(),
                MediaType.IMAGE_JPEG_VALUE,
                croppedContent
            );
        } catch (IOException | RuntimeException exception) {
            return image;
        }
    }

    private Rectangle detectCropBounds(BufferedImage originalImage) {
        Rectangle contentRows = detectPhoneContentRows(originalImage);
        BufferedImage rowCroppedImage = originalImage.getSubimage(
            contentRows.x,
            contentRows.y,
            contentRows.width,
            contentRows.height
        );

        Rectangle foregroundBounds = detectForegroundBounds(rowCroppedImage);
        if (foregroundBounds == null) {
            return contentRows;
        }

        Rectangle paddedForeground = pad(
            foregroundBounds,
            rowCroppedImage.getWidth(),
            rowCroppedImage.getHeight()
        );
        double cropArea = paddedForeground.getWidth() * paddedForeground.getHeight();
        double sourceArea = (double) rowCroppedImage.getWidth() * rowCroppedImage.getHeight();
        if (cropArea < sourceArea * MIN_CROP_AREA_RATIO) {
            return contentRows;
        }

        return new Rectangle(
            contentRows.x + paddedForeground.x,
            contentRows.y + paddedForeground.y,
            paddedForeground.width,
            paddedForeground.height
        );
    }

    private Rectangle detectPhoneContentRows(BufferedImage image) {
        int width = image.getWidth();
        int height = image.getHeight();
        boolean[] contentRows = new boolean[height];

        for (int y = 0; y < height; y++) {
            int darkPixels = 0;
            for (int x = 0; x < width; x++) {
                if (brightness(image.getRGB(x, y)) < DARK_ROW_THRESHOLD) {
                    darkPixels++;
                }
            }
            double darkFraction = darkPixels / (double) width;
            contentRows[y] = darkFraction < DARK_ROW_FRACTION_THRESHOLD;
        }

        Run longestRun = longestRun(contentRows);
        if (longestRun == null || longestRun.length() < height * 0.15d) {
            return new Rectangle(0, 0, width, height);
        }

        int top = Math.max(0, longestRun.start() - 8);
        int bottom = Math.min(height - 1, longestRun.end() + 8);
        return new Rectangle(0, top, width, bottom - top + 1);
    }

    private Rectangle detectForegroundBounds(BufferedImage image) {
        BufferedImage detectionImage = scaleForDetection(image);
        int width = detectionImage.getWidth();
        int height = detectionImage.getHeight();
        int[] background = estimateBorderMedian(detectionImage);
        boolean[] mask = new boolean[width * height];

        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                int rgb = detectionImage.getRGB(x, y);
                double brightness = brightness(rgb);
                int max = Math.max(red(rgb), Math.max(green(rgb), blue(rgb)));
                int min = Math.min(red(rgb), Math.min(green(rgb), blue(rgb)));
                double distance = colorDistance(rgb, background);
                mask[y * width + x] = brightness > 18.0d
                    && (distance > BACKGROUND_DISTANCE_THRESHOLD || (brightness < 238.0d && max - min > 10));
            }
        }

        Rectangle scaledBounds = largestComponentBounds(mask, width, height);
        if (scaledBounds == null) {
            return null;
        }

        double scaleX = image.getWidth() / (double) width;
        double scaleY = image.getHeight() / (double) height;
        int x = Math.max(0, (int) Math.floor(scaledBounds.x * scaleX));
        int y = Math.max(0, (int) Math.floor(scaledBounds.y * scaleY));
        int right = Math.min(
            image.getWidth() - 1,
            (int) Math.ceil((scaledBounds.x + scaledBounds.width) * scaleX) - 1
        );
        int bottom = Math.min(
            image.getHeight() - 1,
            (int) Math.ceil((scaledBounds.y + scaledBounds.height) * scaleY) - 1
        );
        return new Rectangle(x, y, right - x + 1, bottom - y + 1);
    }

    private BufferedImage scaleForDetection(BufferedImage image) {
        int width = image.getWidth();
        int height = image.getHeight();
        int maxDimension = Math.max(width, height);
        if (maxDimension <= DETECTION_MAX_DIMENSION) {
            return image;
        }

        double scale = DETECTION_MAX_DIMENSION / (double) maxDimension;
        int targetWidth = Math.max(1, (int) Math.round(width * scale));
        int targetHeight = Math.max(1, (int) Math.round(height * scale));
        BufferedImage scaledImage = new BufferedImage(targetWidth, targetHeight, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = scaledImage.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            graphics.drawImage(image, 0, 0, targetWidth, targetHeight, null);
        } finally {
            graphics.dispose();
        }
        return scaledImage;
    }

    private int[] estimateBorderMedian(BufferedImage image) {
        int width = image.getWidth();
        int height = image.getHeight();
        int borderSize = Math.max(1, Math.min(width, height) / 20);
        int maxSamples = ((width * borderSize) + (height * borderSize)) * 2;
        int[] reds = new int[maxSamples];
        int[] greens = new int[maxSamples];
        int[] blues = new int[maxSamples];
        int sampleCount = 0;

        for (int y = 0; y < borderSize; y++) {
            for (int x = 0; x < width; x++) {
                sampleCount = collectSample(image.getRGB(x, y), reds, greens, blues, sampleCount);
                sampleCount = collectSample(image.getRGB(x, height - 1 - y), reds, greens, blues, sampleCount);
            }
        }
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < borderSize; x++) {
                sampleCount = collectSample(image.getRGB(x, y), reds, greens, blues, sampleCount);
                sampleCount = collectSample(image.getRGB(width - 1 - x, y), reds, greens, blues, sampleCount);
            }
        }

        return new int[] {
            median(reds, sampleCount),
            median(greens, sampleCount),
            median(blues, sampleCount)
        };
    }

    private int collectSample(int rgb, int[] reds, int[] greens, int[] blues, int index) {
        reds[index] = red(rgb);
        greens[index] = green(rgb);
        blues[index] = blue(rgb);
        return index + 1;
    }

    private int median(int[] values, int length) {
        int[] copy = Arrays.copyOf(values, length);
        Arrays.sort(copy);
        return copy[length / 2];
    }

    private Rectangle largestComponentBounds(boolean[] mask, int width, int height) {
        boolean[] visited = new boolean[mask.length];
        int[] stack = new int[mask.length];
        int minimumArea = Math.max(20, (int) Math.round(mask.length * 0.0015d));
        Component best = null;

        for (int index = 0; index < mask.length; index++) {
            if (!mask[index] || visited[index]) {
                continue;
            }

            Component component = floodFill(mask, visited, stack, width, height, index);
            if (component.area() < minimumArea) {
                continue;
            }
            if (best == null || component.score() > best.score()) {
                best = component;
            }
        }

        if (best == null) {
            return null;
        }
        return new Rectangle(
            best.minX(),
            best.minY(),
            best.maxX() - best.minX() + 1,
            best.maxY() - best.minY() + 1
        );
    }

    private Component floodFill(boolean[] mask, boolean[] visited, int[] stack, int width, int height, int startIndex) {
        int stackSize = 0;
        stack[stackSize++] = startIndex;
        visited[startIndex] = true;
        int area = 0;
        int minX = width - 1;
        int maxX = 0;
        int minY = height - 1;
        int maxY = 0;

        while (stackSize > 0) {
            int current = stack[--stackSize];
            int x = current % width;
            int y = current / width;
            area++;
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);

            for (int ny = y - 1; ny <= y + 1; ny++) {
                if (ny < 0 || ny >= height) {
                    continue;
                }
                for (int nx = x - 1; nx <= x + 1; nx++) {
                    if (nx < 0 || nx >= width || (nx == x && ny == y)) {
                        continue;
                    }
                    int neighborIndex = ny * width + nx;
                    if (mask[neighborIndex] && !visited[neighborIndex]) {
                        visited[neighborIndex] = true;
                        stack[stackSize++] = neighborIndex;
                    }
                }
            }
        }

        return new Component(area, minX, minY, maxX, maxY);
    }

    private Rectangle pad(Rectangle bounds, int sourceWidth, int sourceHeight) {
        int padX = Math.max(18, (int) Math.round(bounds.width * 0.14d));
        int padY = Math.max(18, (int) Math.round(bounds.height * 0.11d));
        int x = Math.max(0, bounds.x - padX);
        int y = Math.max(0, bounds.y - padY);
        int right = Math.min(sourceWidth - 1, bounds.x + bounds.width - 1 + padX);
        int bottom = Math.min(sourceHeight - 1, bounds.y + bounds.height - 1 + padY);
        return new Rectangle(x, y, right - x + 1, bottom - y + 1);
    }

    private boolean isMeaningfulCrop(BufferedImage originalImage, Rectangle cropBounds) {
        if (cropBounds == null || cropBounds.width <= 0 || cropBounds.height <= 0) {
            return false;
        }
        if (cropBounds.width > originalImage.getWidth() || cropBounds.height > originalImage.getHeight()) {
            return false;
        }
        return !nearlyFullFrame(originalImage, cropBounds);
    }

    private boolean nearlyFullFrame(BufferedImage originalImage, Rectangle cropBounds) {
        double cropArea = cropBounds.getWidth() * cropBounds.getHeight();
        double sourceArea = (double) originalImage.getWidth() * originalImage.getHeight();
        return cropArea >= sourceArea * 0.96d;
    }

    private BufferedImage copyCrop(BufferedImage image, Rectangle cropBounds) {
        BufferedImage cropped = new BufferedImage(cropBounds.width, cropBounds.height, BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = cropped.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            graphics.drawImage(
                image,
                0,
                0,
                cropBounds.width,
                cropBounds.height,
                cropBounds.x,
                cropBounds.y,
                cropBounds.x + cropBounds.width,
                cropBounds.y + cropBounds.height,
                null
            );
        } finally {
            graphics.dispose();
        }
        return cropped;
    }

    private byte[] encodeJpeg(BufferedImage image) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        if (!ImageIO.write(image, "jpg", output)) {
            return new byte[0];
        }
        return output.toByteArray();
    }

    private double colorDistance(int rgb, int[] background) {
        int redDistance = red(rgb) - background[0];
        int greenDistance = green(rgb) - background[1];
        int blueDistance = blue(rgb) - background[2];
        return Math.sqrt(redDistance * redDistance + greenDistance * greenDistance + blueDistance * blueDistance);
    }

    private double brightness(int rgb) {
        return (red(rgb) + green(rgb) + blue(rgb)) / 3.0d;
    }

    private int red(int rgb) {
        return (rgb >> 16) & 0xff;
    }

    private int green(int rgb) {
        return (rgb >> 8) & 0xff;
    }

    private int blue(int rgb) {
        return rgb & 0xff;
    }

    private Run longestRun(boolean[] values) {
        Run best = null;
        int start = -1;

        for (int index = 0; index < values.length; index++) {
            if (values[index]) {
                if (start < 0) {
                    start = index;
                }
            } else if (start >= 0) {
                best = longer(best, new Run(start, index - 1));
                start = -1;
            }
        }

        if (start >= 0) {
            best = longer(best, new Run(start, values.length - 1));
        }
        return best;
    }

    private Run longer(Run current, Run candidate) {
        if (current == null || candidate.length() > current.length()) {
            return candidate;
        }
        return current;
    }

    private record Run(int start, int end) {
        int length() {
            return end - start + 1;
        }
    }

    private record Component(int area, int minX, int minY, int maxX, int maxY) {
        double score() {
            int boxArea = (maxX - minX + 1) * (maxY - minY + 1);
            return area + boxArea * 0.015d;
        }
    }

    private static class ProcessedMultipartFile implements MultipartFile {

        private final String name;
        private final String originalFilename;
        private final String contentType;
        private final byte[] content;

        private ProcessedMultipartFile(String name, String originalFilename, String contentType, byte[] content) {
            this.name = name;
            this.originalFilename = originalFilename;
            this.contentType = contentType;
            this.content = Arrays.copyOf(content, content.length);
        }

        @Override
        public String getName() {
            return name;
        }

        @Override
        public String getOriginalFilename() {
            return originalFilename;
        }

        @Override
        public String getContentType() {
            return contentType;
        }

        @Override
        public boolean isEmpty() {
            return content.length == 0;
        }

        @Override
        public long getSize() {
            return content.length;
        }

        @Override
        public byte[] getBytes() {
            return Arrays.copyOf(content, content.length);
        }

        @Override
        public InputStream getInputStream() {
            return new ByteArrayInputStream(content);
        }

        @Override
        public void transferTo(java.io.File dest) throws IOException {
            org.springframework.util.FileCopyUtils.copy(content, dest);
        }
    }
}
