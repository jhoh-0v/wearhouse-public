import { useEffect, useState } from "react";
import {
  Home,
  LogOut,
  Package,
  Shirt,
  ShoppingBag,
  Sparkles,
  Store,
  User,
  Users,
} from "lucide-react";
import LoginPage from "./components/LoginPage";
import ItemDetail from "./components/closet/ItemDetail";
import ItemList from "./components/closet/ItemList";
import ItemRegistration from "./components/closet/ItemRegistration";
import CommunityList from "./components/community/CommunityList";
import PostCreate from "./components/community/PostCreate";
import PostDetail from "./components/community/PostDetail";
import ChatRoom from "./components/chat/ChatRoom";
import ChatRoomList from "./components/chat/ChatRoomList";
import MarketplaceCreate from "./components/marketplace/MarketplaceCreate";
import MarketplaceDetail from "./components/marketplace/MarketplaceDetail";
import MarketplaceList from "./components/marketplace/MarketplaceList";
import OutfitCreate from "./components/outfits/OutfitCreate";
import OutfitDetail from "./components/outfits/OutfitDetail";
import OutfitList from "./components/outfits/OutfitList";
import ProfileScreen from "./components/profile/ProfileScreen";
import RecommendationScreen from "./components/recommendation/RecommendationScreen";
import VirtualTryOnScreen from "./components/virtual-tryon/VirtualTryOnScreen";
import { Button } from "./components/ui/button";
import { Card } from "./components/ui/card";
import {
  CanonicalUser,
  LoginRequest,
  SignupRequest,
  getCurrentUser,
  login,
  refreshAccessToken,
  signup,
} from "./api/auth";
import { CanonicalOutfit } from "./api/outfits";
import {
  ApiRequestError,
  getErrorMessage,
  isAuthErrorCode,
} from "./api/http";
import {
  clearSessionTokens,
  readSessionTokens,
  writeSessionTokens,
} from "./session/tokenStorage";

type RootTab =
  | "home"
  | "closet"
  | "outfits"
  | "community"
  | "marketplace"
  | "profile";

interface AuthSession {
  accessToken: string;
  refreshToken: string | null;
  user: CanonicalUser;
}

type SessionStatus = "bootstrapping" | "signed_out" | "authenticated";
type HomePage = "landing" | "recommendation" | "virtual-tryon";
type ClosetPage = "list" | "create" | "detail";
type CommunityPage = "feed" | "detail" | "create";
type MarketplacePage = "list" | "create" | "detail" | "chat-list" | "chat-room";
type OutfitPage = "list" | "detail" | "create";

interface TabConfig {
  id: RootTab;
  label: string;
  icon: typeof Home;
}

const ROOT_TABS: TabConfig[] = [
  {
    id: "home",
    label: "Home",
    icon: Home,
  },
  {
    id: "closet",
    label: "Closet",
    icon: ShoppingBag,
  },
  {
    id: "outfits",
    label: "Outfits",
    icon: Shirt,
  },
  {
    id: "community",
    label: "Community",
    icon: Users,
  },
  {
    id: "marketplace",
    label: "Marketplace",
    icon: Store,
  },
  {
    id: "profile",
    label: "Profile",
    icon: User,
  },
];

export default function App() {
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>(
    "bootstrapping",
  );
  const [activeTab, setActiveTab] = useState<RootTab>("home");
  const [homePage, setHomePage] = useState<HomePage>("landing");
  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [closetPage, setClosetPage] = useState<ClosetPage>("list");
  const [selectedClothingItemId, setSelectedClothingItemId] = useState<string | null>(
    null,
  );
  const [marketplacePage, setMarketplacePage] = useState<MarketplacePage>("list");
  const [selectedMarketplaceItemId, setSelectedMarketplaceItemId] = useState<
    string | null
  >(null);
  const [marketplaceReloadKey, setMarketplaceReloadKey] = useState(0);
  const [selectedChatRoomId, setSelectedChatRoomId] = useState<string | null>(null);
  const [outfitPage, setOutfitPage] = useState<OutfitPage>("list");
  const [selectedOutfit, setSelectedOutfit] = useState<CanonicalOutfit | null>(null);
  const [communityPage, setCommunityPage] = useState<CommunityPage>("feed");
  const [selectedCommunityPostId, setSelectedCommunityPostId] = useState<
    string | null
  >(null);

  useEffect(() => {
    let cancelled = false;

    async function bootstrapSession() {
      const storedTokens = readSessionTokens();

      if (!storedTokens.accessToken && !storedTokens.refreshToken) {
        if (!cancelled) {
          setSessionStatus("signed_out");
        }
        return;
      }

      try {
        const restoredSession = await resolveSession(
          storedTokens.accessToken,
          storedTokens.refreshToken,
        );

        if (cancelled) {
          return;
        }

        writeSessionTokens({
          accessToken: restoredSession.accessToken,
          refreshToken: restoredSession.refreshToken,
        });
        setSession(restoredSession);
        setSessionStatus("authenticated");
      } catch (error) {
        clearSessionTokens();

        if (!cancelled) {
          setSession(null);
          setSessionStatus("signed_out");
          setSessionMessage(getErrorMessage(error));
        }
      }
    }

    bootstrapSession();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogin = async (request: LoginRequest) => {
    setIsSubmitting(true);
    setSessionMessage(null);

    try {
      const response = await login(request);
      const nextSession = await resolveSession(
        response.data.access_token,
        response.data.refresh_token,
      );

      writeSessionTokens({
        accessToken: nextSession.accessToken,
        refreshToken: nextSession.refreshToken,
      });

      setSession(nextSession);
      setSessionStatus("authenticated");
      setHomePage("landing");
      setActiveTab("home");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignup = async (request: SignupRequest) => {
    setIsSubmitting(true);
    setSessionMessage(null);

    try {
      await signup(request);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = () => {
    clearSessionTokens();
    setSession(null);
    setSessionStatus("signed_out");
    setSessionMessage(null);
    setHomePage("landing");
    setActiveTab("home");
  };

  const handleSelectTab = (tab: RootTab) => {
    setActiveTab(tab);

    if (tab !== "home") {
      setHomePage("landing");
    }

    if (tab !== "closet") {
      setClosetPage("list");
      setSelectedClothingItemId(null);
    }

    if (tab !== "marketplace") {
      setMarketplacePage("list");
      setSelectedMarketplaceItemId(null);
      setSelectedChatRoomId(null);
    }

    if (tab !== "outfits") {
      setOutfitPage("list");
      setSelectedOutfit(null);
    }

    if (tab !== "community") {
      setCommunityPage("feed");
      setSelectedCommunityPostId(null);
    }
  };

  const handleOutfitNavigate = (
    page: string,
    payload?: {
      outfit: CanonicalOutfit;
    },
  ) => {
    if (page === "outfit-detail" && payload?.outfit) {
      setSelectedOutfit(payload.outfit);
      setOutfitPage("detail");
      return;
    }

    if (page === "outfit-create") {
      setOutfitPage("create");
      return;
    }

    setOutfitPage("list");
    setSelectedOutfit(null);
  };

  const handleCommunityNavigate = (
    page: string,
    payload?: {
      postId: string;
    },
  ) => {
    if (page === "post-detail" && payload?.postId) {
      setSelectedCommunityPostId(payload.postId);
      setCommunityPage("detail");
      return;
    }

    if (page === "post-create") {
      setCommunityPage("create");
      return;
    }

    setCommunityPage("feed");
    setSelectedCommunityPostId(null);
  };

  const handleMarketplaceNavigate = (
    page: string,
    payload?: {
      marketplaceItemId?: string;
      chatRoomId?: string;
    },
  ) => {
    if (page === "marketplace-detail" && payload?.marketplaceItemId) {
      setSelectedMarketplaceItemId(payload.marketplaceItemId);
      setMarketplacePage("detail");
      return;
    }

    if (page === "marketplace-create") {
      setMarketplacePage("create");
      return;
    }

    if (page === "chat-room-list") {
      setMarketplacePage("chat-list");
      return;
    }

    if (page === "chat-room" && payload?.chatRoomId) {
      setSelectedChatRoomId(payload.chatRoomId);
      setMarketplacePage("chat-room");
      return;
    }

    setMarketplacePage("list");
    setSelectedMarketplaceItemId(null);
    setSelectedChatRoomId(null);
  };

  if (sessionStatus === "bootstrapping") {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)" }}
      >
        <Card className="w-[320px] p-8 text-center border-[#d0e4ff] shadow-lg">
          <p className="text-xs uppercase tracking-[0.24em] text-[#4A90E2] mb-3">
            Phase 1 Auth
          </p>
          <h1 className="text-3xl mb-2" style={{ color: "#4A90E2" }}>
            Wear House
          </h1>
          <p className="text-sm text-gray-600">
            Restoring the authenticated session.
          </p>
        </Card>
      </div>
    );
  }

  if (sessionStatus === "signed_out" || !session) {
    return (
      <LoginPage
        isSubmitting={isSubmitting}
        sessionMessage={sessionMessage}
        onLogin={handleLogin}
        onSignup={handleSignup}
      />
    );
  }

  const activeTabConfig =
    ROOT_TABS.find((tab) => tab.id === activeTab) ?? ROOT_TABS[0];

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-[430px] mx-auto bg-white min-h-screen shadow-xl relative">
        <header className="sticky top-0 z-10 border-b border-[#d0e4ff] bg-white">
          <div
            className="px-4 py-4"
            style={{
              background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
            }}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-[#4A90E2] mb-1">
                  WearHouse Frontend
                </p>
                <h1 className="text-2xl tracking-tight" style={{ color: "#4A90E2" }}>
                  Wear House
                </h1>
              </div>
              <div className="rounded-full bg-white px-3 py-1 text-xs text-[#4A90E2] shadow-sm">
                {activeTabConfig.label}
              </div>
            </div>
          </div>
        </header>

        <main className="pb-24">
          {activeTab === "home" ? (
            homePage === "recommendation" ? (
              <RecommendationScreen onBack={() => setHomePage("landing")} />
            ) : homePage === "virtual-tryon" ? (
              <VirtualTryOnScreen onBack={() => setHomePage("landing")} />
            ) : (
              <HomeContent
                user={session.user}
                onNavigate={handleSelectTab}
                onLogout={handleLogout}
                onOpenRecommendation={() => setHomePage("recommendation")}
                onOpenVirtualTryOn={() => setHomePage("virtual-tryon")}
              />
            )
          ) : activeTab === "closet" ? (
            closetPage === "create" ? (
              <ItemRegistration
                onBack={() => setClosetPage("list")}
                onComplete={() => setClosetPage("list")}
              />
            ) : closetPage === "detail" && selectedClothingItemId ? (
              <ItemDetail
                clothingItemId={selectedClothingItemId}
                onBack={() => {
                  setClosetPage("list");
                  setSelectedClothingItemId(null);
                }}
                onDeleted={() => {
                  setClosetPage("list");
                  setSelectedClothingItemId(null);
                }}
              />
            ) : (
              <ItemList
                onBack={() => handleSelectTab("home")}
                onCreate={() => setClosetPage("create")}
                onOpenItem={(clothingItemId) => {
                  setSelectedClothingItemId(clothingItemId);
                  setClosetPage("detail");
                }}
              />
            )
          ) : activeTab === "outfits" ? (
            outfitPage === "create" ? (
              <OutfitCreate
                onBack={() => handleOutfitNavigate("outfit")}
                onCreated={(outfit) =>
                  handleOutfitNavigate("outfit-detail", {
                    outfit,
                  })
                }
              />
            ) : outfitPage === "detail" && selectedOutfit ? (
              <OutfitDetail
                outfit={selectedOutfit}
                onBack={() => handleOutfitNavigate("outfit")}
                onCreate={() => handleOutfitNavigate("outfit-create")}
              />
            ) : (
              <OutfitList
                onBack={() => handleSelectTab("home")}
                onNavigate={handleOutfitNavigate}
              />
            )
          ) : activeTab === "community" ? (
            communityPage === "create" ? (
              <PostCreate onBack={() => handleCommunityNavigate("community")} />
            ) : communityPage === "detail" && selectedCommunityPostId ? (
              <PostDetail
                currentUser={session.user}
                postId={selectedCommunityPostId}
                onNavigate={(page) => handleCommunityNavigate(page)}
              />
            ) : (
              <CommunityList
                currentUser={session.user}
                onNavigate={handleCommunityNavigate}
              />
            )
          ) : activeTab === "marketplace" ? (
            marketplacePage === "create" ? (
              <MarketplaceCreate
                onBack={() => handleMarketplaceNavigate("marketplace")}
                onCreated={(item) => {
                  setMarketplaceReloadKey((current) => current + 1);
                  handleMarketplaceNavigate("marketplace-detail", {
                    marketplaceItemId: item.id,
                  });
                }}
              />
            ) : marketplacePage === "detail" && selectedMarketplaceItemId ? (
              <MarketplaceDetail
                marketplaceItemId={selectedMarketplaceItemId}
                currentUserId={session.user.id}
                onBack={() => handleMarketplaceNavigate("marketplace")}
                onOpenChatList={() => handleMarketplaceNavigate("chat-room-list")}
                onOpenChatRoom={(chatRoomId) =>
                  handleMarketplaceNavigate("chat-room", {
                    chatRoomId,
                  })
                }
                onDeleted={() => {
                  setMarketplaceReloadKey((current) => current + 1);
                  handleMarketplaceNavigate("marketplace");
                }}
                onUpdated={() => {
                  setMarketplaceReloadKey((current) => current + 1);
                }}
              />
            ) : marketplacePage === "chat-list" ? (
              <ChatRoomList
                currentUserId={session.user.id}
                onBack={() => handleMarketplaceNavigate("marketplace")}
                onOpenChatRoom={(chatRoomId) =>
                  handleMarketplaceNavigate("chat-room", {
                    chatRoomId,
                  })
                }
              />
            ) : marketplacePage === "chat-room" && selectedChatRoomId ? (
              <ChatRoom
                chatRoomId={selectedChatRoomId}
                currentUserId={session.user.id}
                onBack={() => handleMarketplaceNavigate("chat-room-list")}
              />
            ) : (
              <MarketplaceList
                currentUserId={session.user.id}
                reloadKey={marketplaceReloadKey}
                onNavigate={handleMarketplaceNavigate}
              />
            )
          ) : activeTab === "profile" ? (
            <ProfileScreen
              user={session.user}
              onLogout={handleLogout}
              onUserUpdated={(nextUser) =>
                setSession((currentSession) =>
                  currentSession
                    ? {
                        ...currentSession,
                        accessToken:
                          readSessionTokens().accessToken ?? currentSession.accessToken,
                        user: nextUser,
                      }
                    : currentSession,
                )
              }
            />
          ) : null}
        </main>

        <nav className="fixed bottom-0 left-0 right-0 max-w-[430px] mx-auto border-t border-gray-200 bg-white shadow-lg">
          <div className="grid grid-cols-6 h-18 px-1">
            {ROOT_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.id === activeTab;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectTab(tab.id)}
                  className={`flex flex-col items-center justify-center gap-1 px-1 py-2 transition-colors ${
                    isActive ? "text-[#4A90E2]" : "text-gray-400"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[10px] leading-none">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}

async function resolveSession(
  accessToken: string | null,
  refreshToken: string | null,
): Promise<AuthSession> {
  let nextAccessToken = accessToken;

  if (!nextAccessToken) {
    if (!refreshToken) {
      throw new Error("No active session is available.");
    }

    const refreshResponse = await refreshAccessToken(refreshToken);
    nextAccessToken = refreshResponse.data.access_token;
  }

  try {
    const userResponse = await getCurrentUser(nextAccessToken);

    return {
      accessToken: nextAccessToken,
      refreshToken,
      user: userResponse.data,
    };
  } catch (error) {
    if (
      refreshToken &&
      error instanceof ApiRequestError &&
      isAuthErrorCode(error.code)
    ) {
      const refreshResponse = await refreshAccessToken(refreshToken);
      const userResponse = await getCurrentUser(refreshResponse.data.access_token);

      return {
        accessToken: refreshResponse.data.access_token,
        refreshToken,
        user: userResponse.data,
      };
    }

    throw error;
  }
}

function HomeContent({
  user,
  onNavigate,
  onLogout,
  onOpenRecommendation,
  onOpenVirtualTryOn,
}: {
  user: CanonicalUser;
  onNavigate: (tab: RootTab) => void;
  onLogout: () => void;
  onOpenRecommendation: () => void;
  onOpenVirtualTryOn: () => void;
}) {
  const quickAccessTabs = ROOT_TABS.filter((tab) => tab.id !== "home").slice(0, 4);

  return (
    <div className="p-4 space-y-6">
      <div
        className="rounded-xl p-6 shadow-sm border border-[#d0e4ff]"
        style={{
          background: "linear-gradient(135deg, #e8f2ff 0%, #f5f9ff 100%)",
        }}
      >
        <p className="text-xs uppercase tracking-[0.24em] text-[#4A90E2] mb-3">
          Canonical Session
        </p>
        <h2 className="text-2xl mb-2" style={{ color: "#4A90E2" }}>
          Welcome, {user.display_name}
        </h2>
        <p className="text-gray-600">
          The active mobile client is backend-driven, uses the documented root
          sections, and restores the authenticated canonical user session through
          the backend auth/profile APIs.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {quickAccessTabs.map((tab) => {
          const Icon = tab.icon;

          return (
            <Card
              key={tab.id}
              className="p-4 cursor-pointer hover:shadow-md transition-shadow border-[#d0e4ff]"
              style={{ backgroundColor: "#e8f2ff" }}
              onClick={() => onNavigate(tab.id)}
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <div
                  className="w-12 h-12 rounded-full flex items-center justify-center bg-white"
                  style={{ color: "#4A90E2" }}
                >
                  <Icon className="w-6 h-6" />
                </div>
                <span className="text-sm">{tab.label}</span>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="p-5 border-[#d0e4ff]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-gray-800 mb-1">
              Session foundation
            </p>
            <p className="text-sm text-gray-600">
              Protected requests now rely on bearer tokens and refresh through
              the canonical auth endpoints instead of a mock local login flag.
            </p>
          </div>
          <Package className="w-5 h-5 text-[#4A90E2]" />
        </div>
      </Card>

      <Card className="p-5 border-[#d0e4ff]">
        <div className="space-y-3">
          <div>
            <p className="text-sm font-semibold text-gray-800 mb-1">
              Recommendation flow
            </p>
            <p className="text-sm text-gray-600">
              Generate canonical recommendation results from the backend and submit
              canonical feedback without any client-side recommendation logic.
            </p>
          </div>
          <Button
            type="button"
            onClick={onOpenRecommendation}
            style={{ backgroundColor: "#4A90E2", color: "white" }}
          >
            Open Recommendation Screen
          </Button>
        </div>
      </Card>

      <Card className="p-5 border-[#d0e4ff]">
        <div className="space-y-3">
          <div>
            <p className="text-sm font-semibold text-gray-800 mb-1">
              Virtual try-on flow
            </p>
            <p className="text-sm text-gray-600">
              Submit canonical clothing selections to the backend virtual try-on
              preview endpoint and render the returned `MediaAsset` result only.
            </p>
          </div>
          <Button
            type="button"
            onClick={onOpenVirtualTryOn}
            style={{ backgroundColor: "#4A90E2", color: "white" }}
          >
            <Sparkles className="w-4 h-4 mr-2" />
            Open Virtual Try-On Screen
          </Button>
        </div>
      </Card>

      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={onLogout}
      >
        <LogOut className="w-4 h-4 mr-2" />
        Sign Out
      </Button>
    </div>
  );
}
