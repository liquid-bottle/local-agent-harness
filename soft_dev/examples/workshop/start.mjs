import { openWorkshop } from './booking.mjs';
import { listenAs } from './http.mjs';

const workshop = openWorkshop();
const sites = [];
try {
  for (const member of ['A', 'B']) {
    const site = await listenAs(workshop, member);
    sites.push(site);
    console.log(`体验账号 ${member}  ${site.url}`);
  }
  console.log('先打开两个地址，再依次报名。按 Ctrl+C 退出，重启后恢复空位。');
  await new Promise(resolve => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
  });
} finally {
  await Promise.all(sites.map(site => site.close()));
  workshop.close();
}
