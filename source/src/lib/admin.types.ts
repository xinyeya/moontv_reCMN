export interface AdminConfig {
  ConfigFile?: string;
  SubscriptionConfig?: {
    subscriptionUrl?: string;
    autoUpdate?: boolean;
    updateInterval?: number;
    lastUpdated?: number;
    importMode?: 'overwrite' | 'merge';
  };
  SiteConfig: {
    EnhancedAccess?: import('@/lib/enhanced-policy').EnhancedAccessPolicy;
    DoubanProxyType?: string;
    DoubanImageProxyType?: string;
    DoubanImageProxy?: string;
    DanmakuApiBaseUrl?: string;
    DanmakuSourceMode?: 'self' | 'public-fallback';
    TVBoxEnabled?: boolean;
    TVBoxPassword?: string;
    PlaybackSaveInterval?: number;
    SiteName: string;
    Announcement: string;
    SearchDownstreamMaxPage: number;
    SiteInterfaceCacheTime: number;
    ImageProxy: string;
    DoubanProxy: string;
    DisableYellowFilter: boolean;
  };
  UserConfig: {
    Groups?: { name: string; sourceKeys: string[] }[];
    AllowRegister: boolean;
    RequireLogin: boolean;
    InviteCodes: InviteCode[];
    Users: {
      username: string;
      invitedBy?: string;
      note?: string;
      role: 'user' | 'admin' | 'owner';
      banned?: boolean;
      group?: string;
      lastOnline?: number;
      createdAt?: number;
      lastLoginAt?: number;
      lastLoginDevice?: 'pc' | 'android' | 'other';
    }[];
  };
  SourceConfig: {
    key: string;
    name: string;
    api: string;
    detail?: string;
    from: 'config' | 'custom';
    disabled?: boolean;
  }[];
  CustomCategories: {
    name?: string;
    type: 'movie' | 'tv';
    query: string;
    from: 'config' | 'custom';
    disabled?: boolean;
  }[];
}

export interface InviteCode {
  personalFor?: string;
  code: string;
  enabled: boolean;
  createdAt: number;
  createdBy: string;
  useCount: number;
  lastUsedAt?: number;
}

export interface AdminConfigResult {
  Role: 'owner' | 'admin';
  Config: AdminConfig;
}
