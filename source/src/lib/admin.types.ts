export interface AdminConfig {
  SiteConfig: {
    SiteName: string;
    Announcement: string;
    SearchDownstreamMaxPage: number;
    SiteInterfaceCacheTime: number;
    ImageProxy: string;
    DoubanProxy: string;
    DisableYellowFilter: boolean;
  };
  UserConfig: {
    AllowRegister: boolean;
    RequireLogin: boolean;
    InviteCodes: InviteCode[];
    Users: {
      username: string;
      role: 'user' | 'admin' | 'owner';
      banned?: boolean;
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
