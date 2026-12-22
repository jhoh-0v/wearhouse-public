package modules.media.service;

public enum MediaStorageNamespace {
    UPLOADS("uploads"),
    CLOSET("closet"),
    PROFILE("profile"),
    VIRTUAL_TRY_ON("virtual-try-on");

    private final String pathSegment;

    MediaStorageNamespace(String pathSegment) {
        this.pathSegment = pathSegment;
    }

    public String pathSegment() {
        return pathSegment;
    }
}
