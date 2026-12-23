import React from 'react';
import clsx from 'clsx';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';

import styles from './index.module.css';

export default function HomepageHeader(): JSX.Element {
  const {siteConfig} = useDocusaurusContext();
  return (
    <header className={clsx('hero', styles.heroBanner)}>
      <picture className={styles.heroPicture} aria-hidden="true">
        <source
          type="image/avif"
          srcSet="/img/header-mobile.avif 800w, /img/header.avif 1600w"
          sizes="100vw"
        />
        <source
          type="image/webp"
          srcSet="/img/header-mobile.webp 800w, /img/header.webp 1600w"
          sizes="100vw"
        />
        <img
          src="/img/header.jpg"
          alt=""
          width={1600}
          height={634}
          loading="eager"
          decoding="async"
          fetchPriority="high"
          className={styles.heroImage}
        />
      </picture>
      <div className={styles.heroOverlay} />
      <div className={styles.heroContent}>
        <h1 className={styles.heroTitle}>{siteConfig.title}</h1>
      </div>
    </header>
  );
}
