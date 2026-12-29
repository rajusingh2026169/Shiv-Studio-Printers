import React, { useEffect } from 'react';

interface SEOHeadProps {
  title: string;
  description: string;
  keywords?: string;
  canonicalPath?: string;
  ogImage?: string;
}

const DEFAULT_BASE_URL = 'https://shiv-studio.vercel.app';

export const SEOHead: React.FC<SEOHeadProps> = ({
  title,
  description,
  keywords,
  canonicalPath = '/',
  ogImage
}) => {
  useEffect(() => {
    const fullTitle = title.toLowerCase().includes('shiv studio')
      ? title
      : `${title} | Shiv Studio & Printers`;
    document.title = fullTitle;

    const updateMeta = (selector: string, attrName: string, attrValue: string, content: string) => {
      const existing = document.querySelectorAll(selector);
      let el = existing[0] as HTMLMetaElement | undefined;
      if (existing.length > 1) {
        existing.forEach((node, idx) => {
          if (idx > 0) node.remove();
        });
      }
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    updateMeta('meta[name="description"]', 'name', 'description', description);
    if (keywords) {
      updateMeta('meta[name="keywords"]', 'name', 'keywords', keywords);
    }
    updateMeta('meta[property="og:title"]', 'property', 'og:title', fullTitle);
    updateMeta('meta[property="og:description"]', 'property', 'og:description', description);
    updateMeta('meta[name="twitter:title"]', 'name', 'twitter:title', fullTitle);
    updateMeta('meta[name="twitter:description"]', 'name', 'twitter:description', description);

    const normalizedPath = canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`;
    const canonicalUrl = `${DEFAULT_BASE_URL}${normalizedPath}`;
    updateMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);

    if (ogImage) {
      updateMeta('meta[property="og:image"]', 'property', 'og:image', ogImage);
      updateMeta('meta[name="twitter:image"]', 'name', 'twitter:image', ogImage);
    }

    const existingCanonicals = document.querySelectorAll('link[rel="canonical"]');
    let canonicalEl = existingCanonicals[0] as HTMLLinkElement | undefined;
    if (existingCanonicals.length > 1) {
      existingCanonicals.forEach((node, idx) => {
        if (idx > 0) node.remove();
      });
    }
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalUrl);
  }, [title, description, keywords, canonicalPath, ogImage]);

  return null;
};
