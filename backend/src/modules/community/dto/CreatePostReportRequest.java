package modules.community.dto;

import modules.community.entity.PostReportReason;

public class CreatePostReportRequest {

    private PostReportReason reason;
    private String detail;

    public PostReportReason getReason() {
        return reason;
    }

    public void setReason(PostReportReason reason) {
        this.reason = reason;
    }

    public String getDetail() {
        return detail;
    }

    public void setDetail(String detail) {
        this.detail = detail;
    }
}
