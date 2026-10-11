module.exports = {
  env: {
    browser: true,
    es2021: true,
    node: true,
  },
  plugins: ['@typescript-eslint', 'simple-import-sort', 'unused-imports'],
  extends: [
    'eslint:recommended',
    'next',
    'next/core-web-vitals',
    'plugin:@typescript-eslint/recommended',
    'prettier',
  ],
  rules: {
    'no-unused-vars': 'off',
    'no-console': 'warn',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    'react/no-unescaped-entities': 'off',

    'react/display-name': 'off',
    'react/jsx-curly-brace-presence': [
      'warn',
      { props: 'never', children: 'never' },
    ],

    //#region  //*=========== Unused Import ===========
    '@typescript-eslint/no-unused-vars': 'off',
    'unused-imports/no-unused-imports': 'warn',
    'unused-imports/no-unused-vars': [
      'warn',
      {
        vars: 'all',
        varsIgnorePattern: '^_',
        args: 'after-used',
        argsIgnorePattern: '^_',
      },
    ],
    //#endregion  //*======== Unused Import ===========

    //#region  //*=========== Import Sort ===========
    'simple-import-sort/exports': 'warn',
    'simple-import-sort/imports': [
      'warn',
      {
        groups: [
          // ext library & side effect imports
          ['^@?\\w', '^\\u0000'],
          // {s}css files
          ['^.+\\.s?css$'],
          // Lib and hooks
          ['^@/lib', '^@/hooks'],
          // static data
          ['^@/data'],
          // components
          ['^@/components', '^@/container'],
          // zustand store
          ['^@/store'],
          // Other imports
          ['^@/'],
          // relative paths up until 3 level
          [
            '^\\./?$',
            '^\\.(?!/?$)',
            '^\\.\\./?$',
            '^\\.\\.(?!/?$)',
            '^\\.\\./\\.\\./?$',
            '^\\.\\./\\.\\.(?!/?$)',
            '^\\.\\./\\.\\./\\.\\./?$',
            '^\\.\\./\\.\\./\\.\\.(?!/?$)',
          ],
          ['^@/types'],
          // other that didnt fit in
          ['^'],
        ],
      },
    ],
    //#endregion  //*======== Import Sort ===========
  },
  globals: {
    React: true,
    JSX: true,
  },
  overrides: [
    {
      // 观影室迁移自 MoonTVPlus，原实现保留了较完整的 [WatchRoom] 调试日志，
      // 这些日志对排查 WebSocket / WebRTC 连接问题很有用，故在该范围内放开；
      // 这些文件也沿用了原项目的 any 写法（player ref、AudioContext 等）。
      files: [
        'src/lib/watch-room-socket.ts',
        'src/lib/watch-room-navigation.ts',
        'src/hooks/useWatchRoom.ts',
        'src/hooks/useVoiceChat.ts',
        'src/hooks/useScreenShare.ts',
        'src/hooks/usePlaySync.ts',
        'src/components/WatchRoomProvider.tsx',
        'src/components/watch-room/**/*.{ts,tsx}',
        'src/app/watch-room/**/*.{ts,tsx}',
        'src/app/api/watch-room-auth/route.ts',
      ],
      rules: {
        'no-console': 'off',
        '@typescript-eslint/no-explicit-any': 'off',
        // 上游用 `sock!` 之类的非空断言；这里是忠实移植，改动会牵动 WebRTC/播放器逻辑。
        '@typescript-eslint/no-non-null-assertion': 'off',
        // 依赖数组是上游刻意的选择：补全会导致监听器反复重挂、
        // WebRTC 连接与播放器同步定时器被反复重建，反而引入缺陷。
        'react-hooks/exhaustive-deps': 'off',
      },
    },
  ],
};
