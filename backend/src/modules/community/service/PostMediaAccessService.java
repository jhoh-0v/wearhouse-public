package modules.community.service;

import java.util.UUID;
import modules.community.repository.PostRepository;
import org.springframework.stereotype.Service;

@Service
public class PostMediaAccessService {

    private final PostRepository postRepository;

    public PostMediaAccessService(PostRepository postRepository) {
        this.postRepository = postRepository;
    }

    public boolean isReferencedByActivePublicPost(UUID mediaAssetId) {
        return postRepository.existsActivePublicPostReferencingMediaAsset(mediaAssetId);
    }
}
