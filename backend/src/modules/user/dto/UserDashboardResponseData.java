package modules.user.dto;

public record UserDashboardResponseData(
    long clothingItemCount,
    long outfitCount,
    long postCount,
    long marketplaceItemCount,
    long receivedLikeCount,
    String preferredBrand,
    String preferredColor,
    String todayOutfitTitle
) {
}
