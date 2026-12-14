// "Selected projects" on the home page, laid out in two columns.
// Each image is `[folder/file-prefix, widths]`; files are named `<prefix>-<width>.jpg`
// in public/images/selectedProjects. `sizes` is the <img sizes> attribute.

const LARGE = '(max-width: 1500px) 100vw, 1500px';
const MEDIUM = '(max-width: 1000px) 100vw, 1000px';

export const PROJECT_COLUMNS = [
  [
    {
      title: 'Flyer, Brochure & Publication',
      description: "Engaging print materials designed to inform, inspire, and captivate. Each piece combines compelling visuals with clear messaging to effectively communicate your brand's story and offerings.",
      href: 'https://visualtamim.artstation.com/albums/7180650',
      aspect: 'aspect-2',
      sizes: LARGE,
      images: [9, 2, 3, 4, 6].map((n) => [`publication/tamim-khan-annual-report-${n}`, [500, 800, 1080]]),
    },
    {
      title: 'Packaging & Label Design',
      description: 'Creative and functional packaging solutions that make products stand out on the shelf. Designs focus on both aesthetics and usability, ensuring a memorable and impactful customer experience.',
      href: 'https://visualtamim.artstation.com/albums/7540800',
      aspect: 'aspect-1',
      sizes: MEDIUM,
      images: [
        ['packaging/tamim-khan-packaging-01', [500, 800]],
        ['packaging/tamim-khan-packaging-02', [500, 800]],
        ['packaging/tamim-khan-packaging-03', [500, 800]],
        // Only one size of this image exists (no width suffix).
        ['packaging/tamim-khan-packaging-04', null],
        ['packaging/tamim-khan-packaging-05', [500, 800]],
      ],
    },
    {
      title: 'Social Media',
      description: 'Dynamic and visually appealing content crafted for digital platforms. Each design is optimized to boost engagement, strengthen brand presence, and connect with your target audience online.',
      href: 'https://visualtamim.artstation.com/albums/7199639',
      aspect: 'aspect-4',
      sizes: LARGE,
      images: ['fathers-day-gazi-tyre', 'social-media-02', 'gazi-tyre-03', 'social-media-04']
        .map((name) => [`media/tamim-khan-${name}`, [500, 800, 1080]]),
    },
  ],
  [
    { spacer: true },
    {
      title: 'Press Ads',
      description: 'Strategically crafted press advertisements designed to capture attention and generate interest. Each ad is tailored to effectively communicate your message and drive engagement.',
      href: 'https://visualtamim.artstation.com/albums/7199642',
      aspect: 'aspect-2',
      sizes: LARGE,
      images: [1, 2, 3, 4].map((n) => [`press-ads/tamim-khan-press-ads-0${n}`, [500, 800, 1080]]),
    },
    {
      title: 'Logo & Identity Design',
      description: 'Tailored logo and identity designs that encapsulate your brand’s essence. Each design is created to be versatile, memorable, and reflective of your brand values, ensuring a strong visual impact across all platforms.',
      href: 'https://visualtamim.artstation.com/albums/9010331',
      aspect: 'aspect-2',
      sizes: LARGE,
      cycleMs: 1100,
      images: [
        ...[1, 2, 3, 4].map((n) => [`logo&identity/tamim-khan-logo-design-0${n}`, [500, 800, 1080]]),
        ['logo&identity/tamim-khan-logo-design-05', [500, 800]],
      ],
    },
    {
      title: 'Motion Visual',
      description: 'Dynamic motion graphics that bring your brand to life. From animated logos to engaging social media content, each visual is crafted to capture attention and tell a compelling story.',
      href: 'https://visualtamim.artstation.com/albums/7184382',
      aspect: 'aspect-4',
      video: {
        src: 'https://cdn.artstation.com/p/video_sources/001/479/516/gazi-tyres-03.mp4',
        poster: '/images/selectedProjects/motion-visual/tamim-khan-gazitayre-post-01.png',
      },
    },
  ],
];
