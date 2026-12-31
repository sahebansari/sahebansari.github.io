/**
 * Directory data for blog posts.
 *
 * `articleWordCount` exists because the schema.org `wordCount` in the page
 * layout can only see `content`, which by then is the whole rendered page —
 * author bio, share links and nav included. That inflates the count by roughly
 * half. Computing it from the post's own raw markdown keeps the structured
 * data honest about the article itself.
 */
module.exports = {
  eleventyComputed: {
    articleWordCount: (data) => {
      const raw = (data.page && data.page.rawInput) || "";
      const prose = raw
        .replace(/^---[\s\S]*?---/, " ")   // front matter
        .replace(/```[\s\S]*?```/g, " ")   // fenced code blocks
        .replace(/`[^`]*`/g, " ")          // inline code
        .replace(/<[^>]*>/g, " ")          // stray html
        .replace(/[#>*_|\-]+/g, " ");      // markdown punctuation
      const words = prose.trim().match(/\S+/g);
      return words ? words.length : 0;
    },
    // 220 words a minute, and 30 lines of code a minute
    readingTime: (data) => {
      const raw = (data.page && data.page.rawInput) || "";
      const codeLines = (raw.match(/```[\s\S]*?```/g) || [])
        .reduce((sum, block) => sum + Math.max(0, block.split("\n").filter((line) => line.trim()).length - 2), 0);
      const minutes = Math.max(1, Math.round((data.articleWordCount || 0) / 220 + codeLines / 30));
      return `${minutes} min read`;
    },
  },
};
