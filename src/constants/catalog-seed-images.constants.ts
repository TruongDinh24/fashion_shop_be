/**
 * Real Cloudinary image URLs for the seed products, keyed by product slug (position order).
 * `buildImages` in the catalog seeder uses these; a slug missing here falls back to the
 * placeholder `SEED_IMAGE_BASE_URL`.
 */
export const SEED_PRODUCT_IMAGE_URLS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'ao-dau-bong-da-kinetix-home': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1795601972/fashionshop/products/e3f74172-b93a-4ff2-8128-03a46eb0aabf.jpg',
  ],
  'ao-khoac-gio-vietrun-wind': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579800/fashionshop/products/3e06e971-4146-4a7b-bef8-c9bdce7f0ac5.jpg',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579801/fashionshop/products/708775a3-274d-4d05-8dde-5f7cb4a0b0a0.jpg',
  ],
  'ao-khoac-the-thao-stridex-warm': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579817/fashionshop/products/52811a6c-e89a-4ac2-a4c6-0fe50c9386d4.jpg',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579817/fashionshop/products/0f60a8d5-ea19-4300-8d46-a5467bdae934.jpg',
  ],
  'ao-thun-chay-bo-nam-aeroflex-dry': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579753/fashionshop/products/5433255c-53dd-42e9-9496-eadbc05d0d62.jpg',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579753/fashionshop/products/0e2eba47-9ae8-47fc-a564-7fe80ab32dde.webp',
  ],
  'ao-thun-tap-gym-nu-stridex-flex': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579758/fashionshop/products/d5cb7c5d-042f-42e4-8c18-bde5f8e60463.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579758/fashionshop/products/6635f691-6c3d-4412-9327-bdb36582d531.webp',
  ],
  'balo-the-thao-stridex-gear-25l': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579784/fashionshop/products/ab99fb02-7075-4fc9-86de-a6e19a83279f.jpg',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579784/fashionshop/products/c0d78058-80d2-48e8-b7c2-e93f3530ed74.webp',
  ],
  'giay-bong-da-kinetix-striker': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579742/fashionshop/products/1f22ac8f-9667-45a7-8c32-ba9f93bd2a11.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579742/fashionshop/products/9ed68921-9cb7-4827-bf9c-f6b198ad0274.webp',
  ],
  'giay-bong-da-tre-em-kinetix-junior': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579737/fashionshop/products/2f75e001-53f2-4ccb-8eca-a6d401f46d8e.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579737/fashionshop/products/97948951-5dc3-478f-a649-f09823fbe9f3.webp',
  ],
  'giay-bong-ro-kinetix-court-pro': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579776/fashionshop/products/ae832b3f-c6be-4ea9-b017-9f5072aef337.jpg',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579776/fashionshop/products/e6b46e65-bec3-4f96-90f8-da9d17804a71.webp',
  ],
  'giay-chay-bo-aeroflex-pulse-2': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579747/fashionshop/products/94bffe45-50c2-42c1-b5f6-47d514479031.jpg',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579747/fashionshop/products/0d7bfb9b-98fa-4fe6-b2a5-c448370ac64b.webp',
  ],
  'giay-chay-bo-nu-aeroflex-breeze': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579745/fashionshop/products/e26bcad5-26bd-4adf-a933-5be574626b79.jpg',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579745/fashionshop/products/bbb482d3-3975-4e0c-97db-ab746ce46ba2.jpg',
  ],
  'giay-chay-bo-vietrun-lac-hong': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579820/fashionshop/products/155c7d11-82e4-4934-a421-803df69babf2.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579820/fashionshop/products/5129ec4d-b907-441f-9a4f-e65752b9575f.jpg',
  ],
  'giay-tap-gym-stridex-power': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579774/fashionshop/products/abab6fe1-213e-400d-841c-5dd56c8bc5b5.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579774/fashionshop/products/7369280b-954e-4010-8642-6e05e97064e4.webp',
  ],
  'quan-boi-nam-vietrun-wave': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579771/fashionshop/products/cd164bd8-952d-43fa-8c8b-54e40e517092.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579771/fashionshop/products/192e2cdc-c775-43dc-895f-1f51a895e798.jpg',
  ],
  'quan-legging-yoga-stridex-soft': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579804/fashionshop/products/3180fb30-dc79-4b33-b557-33dba637ea48.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579805/fashionshop/products/b6943150-9b9b-4f40-b91a-b6bc15f30aa5.jpg',
  ],
  'quan-short-bong-da-kinetix-match': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579766/fashionshop/products/7c794f22-925a-4c51-8390-3fb5100c19a8.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579766/fashionshop/products/1974fd2d-ebf8-431f-b8de-47a463ccfaab.jpg',
  ],
  'quan-short-chay-bo-aeroflex-sprint': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579731/fashionshop/products/a548cedb-08c6-4ec5-ba47-15432d4d424c.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579731/fashionshop/products/a82047ed-5df6-4d9c-a8fa-25ebda048f29.webp',
  ],
  'tat-bong-da-kinetix-high': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579813/fashionshop/products/bfae44e4-af72-48bd-959c-c52e2badc97e.jpg',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579813/fashionshop/products/59cf28b6-f825-446a-8843-a960b7f07bde.webp',
  ],
  'tat-chay-bo-aeroflex-grip': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579793/fashionshop/products/096dd086-ec4a-4cfa-aa74-40c0cf3d6328.webp',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579794/fashionshop/products/78d0b455-1be2-4526-8a81-10c52d71265b.webp',
  ],
  'tui-trong-yoga-vietrun-mat-bag': [
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579809/fashionshop/products/70d23e12-38f7-42da-85ea-1fbecfc2c690.png',
    'https://res.cloudinary.com/cl9mzjg6/image/upload/v1794579808/fashionshop/products/70d68714-546c-47ea-b5db-785beba6abcd.webp',
  ],
});
