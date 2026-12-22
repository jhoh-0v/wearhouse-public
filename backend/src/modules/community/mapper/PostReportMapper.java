package modules.community.mapper;

import modules.community.dto.PostReportResponseData;
import modules.community.entity.PostReportEntity;
import org.springframework.stereotype.Component;

@Component
public class PostReportMapper {

    public PostReportResponseData toResponse(PostReportEntity entity) {
        return new PostReportResponseData(
            entity.getId(),
            entity.getPostId(),
            entity.getReporterUserId(),
            entity.getReason(),
            entity.getDetail(),
            entity.getCreatedAt()
        );
    }
}
