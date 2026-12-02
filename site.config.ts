export type DefaultTheme = "light" | "dark" | "system";

export const siteConfig = {
  name: "Julian Maggio",
  title: "Julian Maggio",
  description:
    "Building things for the web. Personal website and API of Julian Maggio.",
  url: "https://www.julianmaggio.com",
  githubUrl: "https://github.com/julianmaggio/personal-website",
  author: "Julian Maggio",
  defaultTheme: "system" as DefaultTheme,
  api: {
    title: "Personal Website API",
    description: "Backend API powering julianmaggio.com.",
    version: "1.0.0",
    scalarVersion: "1.84.0",
  },
} as const;

export type SiteConfig = typeof siteConfig;
