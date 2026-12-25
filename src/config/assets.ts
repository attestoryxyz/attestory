/*
 * Picture slots. Every slot is drawn in code until the owner puts a .webp file in public/brand/ and writes its path here
 * (for example "/brand/news.webp"). Sizes are what the layout shows; send twice as many pixels.
 */
export const ASSETS = {
  /** "What's new" card in the sidebar, 188 x 105. */
  news: "" as string,
  /** Three small pictures in "How it works", 80 x 45. */
  thumbs: ["", "", ""] as string[],
};
