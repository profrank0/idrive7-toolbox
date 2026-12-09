'use strict';
/**
 * sample.js - made-up backups for the PC preview (no car there). Invented identifiers and bytes, not a real
 * car's coding; never used on the car (the app marks them "Demo").
 */
function unit(addr, name, sgbd, cafd, blocks, extra) {
    return Object.assign({ addr, name, sgbd,
        parts: [{ cls: 'HWEL', id: '00001A2B', version: '001_002_003', name: 'HWEL_00001A2B_001_002_003' },
            { cls: 'BTLD', id: '00002B3C', version: '004_005_006', name: 'BTLD_00002B3C_004_005_006' },
            { cls: 'SWFL', id: '00003C4D', version: '007_008_009', name: 'SWFL_00003C4D_007_008_009' },
            { cls: 'CAFD', id: cafd[0], version: cafd[1], name: 'CAFD_' + cafd[0] + '_' + cafd[1] }],
        coding: blocks, nrcs: { '31': 240 }, silent: false, asked: 260 }, extra || {});
}
function backups() {
    const now = Date.now();
    const a = { at: now - 3 * 86400e3, ms: 412000, complete: true, withCoding: true, units: [
        unit(0x10, 'BDC gateway', '000A12', ['00000111', '010_002_001'], { '3000': '0102030405060708090A0B0C0D0E0F10', '3001': 'A0A1A2A3' }),
        unit(0x12, 'DME engine', '000B34', ['00000222', '005_001_000'], { '3000': '11223344556677889900AABBCCDDEEFF00112233' }),
        unit(0x40, 'BDC body', '000C56', ['00000333', '012_003_002'], { '3000': '00000000FFFFFFFF0000000011111111', '3010': '0A0B0C0D0E0F', '3050': '01' }),
        unit(0x60, 'KOMBI cluster', '000D78', ['00000444', '003_000_004'], { '3000': 'DEADBEEF00000000' }),
        unit(0x63, 'Head unit', '000E9A', ['00000555', '021_004_000'], { '3000': '0001020304050607', '3100': 'FF' }),
        unit(0x29, 'DSC brakes', '000FBC', ['00000666', '002_002_002'], {}, { nrcs: { '7F': 16 } }),
        unit(0x78, 'IHKA climate', '0010DE', ['00000777', '001_001_001'], { '3000': '0102' }),
    ] };
    const b = JSON.parse(JSON.stringify(a));
    b.at = now - 5 * 60e3;
    b.units[2].coding['3010'] = '0A0B0C0D0E1F';               // a byte changed in the body unit's block
    b.units[4].parts[3].version = '021_004_001';               // the head unit's CAFD a version on
    b.units[4].parts[3].name = 'CAFD_00000555_021_004_001';
    return [b, a];
}
module.exports = { backups };
