// 매체(사이트 종류)별 큰 분류. 도메인 규칙으로 자동 판단하고, 안 맞는 건 화면에서 직접 바꾸면 됨.
export const CATEGORIES = ['개인웹', '기업·단체웹', '스프레드시트', '핀터레스트', '인스타그램', 'p5·코드', '도구·AI', '폰트', '전시·아카이브', '디자인 밖', '기타'];

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const any = (h, list) => list.some((d) => h === d || h.endsWith('.' + d));

const P5 = ['openprocessing.org', 'threejs.org', 'schteppe.github.io', 'ankitjha2603.github.io', 'piellardj.github.io', 'commoners.gitlab.io', 'janeljs.github.io', 'cursoreffects.com', 'codepen.io', 'editor.p5js.org', 'glitch.me', 'jsfiddle.net'];
const TOOL = ['huggingface.co', 'vizcom.ai', 'mixamo.com', 'reallusion.com', 'hitem3d.ai', 'hyper3d.ai', 'polyhaven.com', 'poliigon.com', 'aitestkitchen.withgoogle.com', 'bookup.marco.land', 'masks.constraint.systems', 'grid-type.com', 'asoftmurmur.com', 'figma.com', 'midjourney.com', 'runwayml.com'];
const FONT = ['velvetyne.fr', 'onulfont.com', 'jikjisoft.com', 'j-ltf.com', 'fonts.google.com', 'fontsinuse.com', 'noonnu.cc'];
const ARCHIVE = ['1000posters1000trends.com', 'afterneworder.com', 'melonland.net', 'k-s-t.org', 'jinnniu.github.io', 'fff.cmiscm.com', 'oncuration.com', 'nagizin.com', 'thehtml.review', 'timeisrunningout.omse.co', 'brutalistwebsites.com', 'play.soot.com', 'awwwards.com', 'siteinspire.com', 'godly.website'];
const ORG = ['lab.ag.co.kr', 'hangulggol.com', 'typographyseoul.com', 'thisiswhyimbroke.com', 'buldak.com', 'balmingtiger.com', 'unveil.fr', 'clouarchitects.com', 'tote.design', 'magazine.beattitude.kr', 'kli.korean.go.kr', 'makeall.com', 'visual-instruments.kaist.ac.kr'];
const MISC = ['cafe.naver.com', 'kmug.co.kr', 'umelye-ruchki.ucoz.ru'];
const PERSONAL_HOST = ['neocities.org', 'github.io', 'netlify.app', 'cargo.site', 'vercel.app', 'pages.dev', 'notion.site', 'tumblr.com'];

export function categoryOf(url) {
  const h = host(url);
  if (/pinterest\.|pin\.it$/.test(h)) return '핀터레스트';
  if (/(^|\.)instagram\.com$/.test(h)) return '인스타그램';
  if (h === 'docs.google.com' && /\/spreadsheets\//.test(url)) return '스프레드시트';
  // github.io 같은 개인 호스팅보다 구체적인 목록을 먼저 확인
  if (any(h, P5)) return 'p5·코드';
  if (/notion\.site/.test(h) && /p5/i.test(url)) return 'p5·코드';
  if (any(h, TOOL)) return '도구·AI';
  if (any(h, FONT)) return '폰트';
  if (any(h, ARCHIVE)) return '전시·아카이브';
  if (any(h, ORG)) return '기업·단체웹';
  if (any(h, MISC)) return '기타';
  return '개인웹';
}
