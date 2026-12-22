import { createContext, type PropsWithChildren, useCallback, useContext, useMemo, useState } from 'react';

type CommunityFeedContextValue = {
  commentCounts: Record<string, number>;
  setCommentCount: (postId: string, count: number) => void;
  incrementCommentCount: (postId: string) => void;
};

const CommunityFeedContext = createContext<CommunityFeedContextValue | null>(null);

export function CommunityFeedProvider({ children }: PropsWithChildren) {
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});

  const setCommentCount = useCallback((postId: string, count: number) => {
    setCommentCounts((current) => ({
      ...current,
      [postId]: count,
    }));
  }, []);

  const incrementCommentCount = useCallback((postId: string) => {
    setCommentCounts((current) => ({
      ...current,
      [postId]: (current[postId] ?? 0) + 1,
    }));
  }, []);

  const value = useMemo(
    () => ({
      commentCounts,
      setCommentCount,
      incrementCommentCount,
    }),
    [commentCounts, incrementCommentCount, setCommentCount]
  );

  return <CommunityFeedContext.Provider value={value}>{children}</CommunityFeedContext.Provider>;
}

export function useCommunityFeed() {
  const context = useContext(CommunityFeedContext);

  if (!context) {
    throw new Error('useCommunityFeed must be used within CommunityFeedProvider.');
  }

  return context;
}
