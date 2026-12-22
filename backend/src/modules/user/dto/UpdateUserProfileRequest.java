package modules.user.dto;

import modules.user.entity.UserAccountVisibility;
import modules.user.entity.UserAgeGroup;
import modules.user.entity.UserGender;

public class UpdateUserProfileRequest {

    private String displayName;
    private boolean displayNameSet;
    private String profileImageUrl;
    private boolean profileImageUrlSet;
    private UserAccountVisibility accountVisibility;
    private boolean accountVisibilitySet;
    private UserGender gender;
    private boolean genderSet;
    private UserAgeGroup ageGroup;
    private boolean ageGroupSet;
    private Integer heightCm;
    private boolean heightCmSet;
    private Integer weightKg;
    private boolean weightKgSet;

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
        this.displayNameSet = true;
    }

    public boolean isDisplayNameSet() {
        return displayNameSet;
    }

    public String getProfileImageUrl() {
        return profileImageUrl;
    }

    public void setProfileImageUrl(String profileImageUrl) {
        this.profileImageUrl = profileImageUrl;
        this.profileImageUrlSet = true;
    }

    public boolean isProfileImageUrlSet() {
        return profileImageUrlSet;
    }

    public UserAccountVisibility getAccountVisibility() {
        return accountVisibility;
    }

    public void setAccountVisibility(UserAccountVisibility accountVisibility) {
        this.accountVisibility = accountVisibility;
        this.accountVisibilitySet = true;
    }

    public boolean isAccountVisibilitySet() {
        return accountVisibilitySet;
    }

    public UserGender getGender() {
        return gender;
    }

    public void setGender(UserGender gender) {
        this.gender = gender;
        this.genderSet = true;
    }

    public boolean isGenderSet() {
        return genderSet;
    }

    public UserAgeGroup getAgeGroup() {
        return ageGroup;
    }

    public void setAgeGroup(UserAgeGroup ageGroup) {
        this.ageGroup = ageGroup;
        this.ageGroupSet = true;
    }

    public boolean isAgeGroupSet() {
        return ageGroupSet;
    }

    public Integer getHeightCm() {
        return heightCm;
    }

    public void setHeightCm(Integer heightCm) {
        this.heightCm = heightCm;
        this.heightCmSet = true;
    }

    public boolean isHeightCmSet() {
        return heightCmSet;
    }

    public Integer getWeightKg() {
        return weightKg;
    }

    public void setWeightKg(Integer weightKg) {
        this.weightKg = weightKg;
        this.weightKgSet = true;
    }

    public boolean isWeightKgSet() {
        return weightKgSet;
    }

    public boolean hasAnyUpdates() {
        return displayNameSet
            || profileImageUrlSet
            || accountVisibilitySet
            || genderSet
            || ageGroupSet
            || heightCmSet
            || weightKgSet;
    }
}
