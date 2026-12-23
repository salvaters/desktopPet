/** 本文件由 scripts/pack-models.py 生成，勿手改；重新生成：python3 scripts/pack-models.py */
export const MODELS_RELEASE_TAG = 'models-v1'
const assetBase = `https://github.com/salvaters/desktopPet/releases/download/${MODELS_RELEASE_TAG}`

export interface StoreModel {
  /** 与应用 MODEL_CALIB / 导入 id 一致（pet-model.json 清单保证稳定） */
  id: string
  name: string
  /** Release 资产名（ASCII）：<hash>.zip */
  hash: string
  size: number
  parameterDriven: boolean
  /** 安装包内置（误删可从商店恢复） */
  bundled: boolean
  cover: string | null
}

export const STORE_MODELS: StoreModel[] = [
  {
    "id": "RUPA · 标准模式-0c6440d5",
    "name": "RUPA · 标准模式",
    "hash": "0c6440d5",
    "size": 1812796,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/0c6440d5.webp"
  },
  {
    "id": "doro · 标准模式-2ebde08a",
    "name": "doro · 标准模式",
    "hash": "2ebde08a",
    "size": 4036803,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/2ebde08a.webp"
  },
  {
    "id": "mark_zh-Hans-2ba63b69",
    "name": "mark_zh-Hans",
    "hash": "2ba63b69",
    "size": 2011874,
    "parameterDriven": false,
    "bundled": false,
    "cover": null
  },
  {
    "id": "test-cat",
    "name": "test-cat",
    "hash": "5a7cebe7",
    "size": 4152989,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/5a7cebe7.webp"
  },
  {
    "id": "wanko_ja-18d8a2f8",
    "name": "wanko_ja",
    "hash": "18d8a2f8",
    "size": 4793012,
    "parameterDriven": false,
    "bundled": false,
    "cover": null
  },
  {
    "id": "乃琳 · 标准模式-16249aad",
    "name": "乃琳 · 标准模式",
    "hash": "16249aad",
    "size": 4199741,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/16249aad.webp"
  },
  {
    "id": "乃琳 · 键盘模式-6de9e800",
    "name": "乃琳 · 键盘模式",
    "hash": "6de9e800",
    "size": 3472743,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/6de9e800.webp"
  },
  {
    "id": "井芹仁菜 · 标准模式-49edd387",
    "name": "井芹仁菜 · 标准模式",
    "hash": "49edd387",
    "size": 1364790,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/49edd387.webp"
  },
  {
    "id": "仇远 · 标准模式-a03e15e1",
    "name": "仇远 · 标准模式",
    "hash": "a03e15e1",
    "size": 4266313,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/a03e15e1.webp"
  },
  {
    "id": "动力小猫 · 标准模式-75232daa",
    "name": "动力小猫 · 标准模式",
    "hash": "75232daa",
    "size": 1222394,
    "parameterDriven": true,
    "bundled": true,
    "cover": "models/75232daa.webp"
  },
  {
    "id": "千咲 · 标准模式-53703e1c",
    "name": "千咲 · 标准模式",
    "hash": "53703e1c",
    "size": 4759810,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/53703e1c.webp"
  },
  {
    "id": "卡提 · 标准模式-024fd027",
    "name": "卡提 · 标准模式",
    "hash": "024fd027",
    "size": 5506788,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/024fd027.webp"
  },
  {
    "id": "可莉 · 标准模式-e7f63a78",
    "name": "可莉 · 标准模式",
    "hash": "e7f63a78",
    "size": 619071,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/e7f63a78.webp"
  },
  {
    "id": "园丁 · 标准模式-98e76e1b",
    "name": "园丁 · 标准模式",
    "hash": "98e76e1b",
    "size": 3914902,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/98e76e1b.webp"
  },
  {
    "id": "塑心 · 标准模式-08ad6823",
    "name": "塑心 · 标准模式",
    "hash": "08ad6823",
    "size": 900599,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/08ad6823.webp"
  },
  {
    "id": "大傻椿 · 标准模式-d04b8d4c",
    "name": "大傻椿 · 标准模式",
    "hash": "d04b8d4c",
    "size": 2915691,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/d04b8d4c.webp"
  },
  {
    "id": "大月下 · 标准模式-637b2478",
    "name": "大月下 · 标准模式",
    "hash": "637b2478",
    "size": 6385178,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/637b2478.webp"
  },
  {
    "id": "子音 · 标准模式-366ca2cd",
    "name": "子音 · 标准模式",
    "hash": "366ca2cd",
    "size": 1318123,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/366ca2cd.webp"
  },
  {
    "id": "孽蜥 · 标准模式-d1051be2",
    "name": "孽蜥 · 标准模式",
    "hash": "d1051be2",
    "size": 1955217,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/d1051be2.webp"
  },
  {
    "id": "守夜人 · 标准模式-9a23aa30",
    "name": "守夜人 · 标准模式",
    "hash": "9a23aa30",
    "size": 4791723,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/9a23aa30.webp"
  },
  {
    "id": "守岸人 · 标准模式-d7d9a226",
    "name": "守岸人 · 标准模式",
    "hash": "d7d9a226",
    "size": 6037902,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/d7d9a226.webp"
  },
  {
    "id": "安和昴 · 标准模式-36872709",
    "name": "安和昴 · 标准模式",
    "hash": "36872709",
    "size": 1117532,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/36872709.webp"
  },
  {
    "id": "小女孩 · 标准模式-9d11b79d",
    "name": "小女孩 · 标准模式",
    "hash": "9d11b79d",
    "size": 1648906,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/9d11b79d.webp"
  },
  {
    "id": "小熊猫昊昊 · 标准模式-4088c79e",
    "name": "小熊猫昊昊 · 标准模式",
    "hash": "4088c79e",
    "size": 2281133,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/4088c79e.webp"
  },
  {
    "id": "小熊猫昊昊 · 键盘模式-dbe5752f",
    "name": "小熊猫昊昊 · 键盘模式",
    "hash": "dbe5752f",
    "size": 1624965,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/dbe5752f.webp"
  },
  {
    "id": "弗洛洛 · 标准模式-a79a4acb",
    "name": "弗洛洛 · 标准模式",
    "hash": "a79a4acb",
    "size": 5476715,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/a79a4acb.webp"
  },
  {
    "id": "归终 · 标准模式-164ac27f",
    "name": "归终 · 标准模式",
    "hash": "164ac27f",
    "size": 2901213,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/164ac27f.webp"
  },
  {
    "id": "恐龙流萤 · 标准模式-34f6c812",
    "name": "恐龙流萤 · 标准模式",
    "hash": "34f6c812",
    "size": 4905076,
    "parameterDriven": true,
    "bundled": true,
    "cover": "models/34f6c812.webp"
  },
  {
    "id": "悠米 · 标准模式-2c524a50",
    "name": "悠米 · 标准模式",
    "hash": "2c524a50",
    "size": 1268149,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/2c524a50.webp"
  },
  {
    "id": "愚人金 · 标准模式-f70da3f9",
    "name": "愚人金 · 标准模式",
    "hash": "f70da3f9",
    "size": 4028926,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/f70da3f9.webp"
  },
  {
    "id": "星见雅 · 标准模式-7a96acbe",
    "name": "星见雅 · 标准模式",
    "hash": "7a96acbe",
    "size": 3826602,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/7a96acbe.webp"
  },
  {
    "id": "暴富喵 · 标准模式-220b923e",
    "name": "暴富喵 · 标准模式",
    "hash": "220b923e",
    "size": 1313986,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/220b923e.webp"
  },
  {
    "id": "枫原万叶 · 标准模式-448543a5",
    "name": "枫原万叶 · 标准模式",
    "hash": "448543a5",
    "size": 1777481,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/448543a5.webp"
  },
  {
    "id": "梦之女巫 · 标准模式-9c6d22ee",
    "name": "梦之女巫 · 标准模式",
    "hash": "9c6d22ee",
    "size": 5436290,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/9c6d22ee.webp"
  },
  {
    "id": "河原木桃香 · 标准模式-b577aa36",
    "name": "河原木桃香 · 标准模式",
    "hash": "b577aa36",
    "size": 973411,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/b577aa36.webp"
  },
  {
    "id": "流萤 · 标准模式-614f0540",
    "name": "流萤 · 标准模式",
    "hash": "614f0540",
    "size": 29390657,
    "parameterDriven": true,
    "bundled": true,
    "cover": "models/614f0540.webp"
  },
  {
    "id": "海老塚智 · 标准模式-3ac4ce9c",
    "name": "海老塚智 · 标准模式",
    "hash": "3ac4ce9c",
    "size": 1458351,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/3ac4ce9c.webp"
  },
  {
    "id": "温蒂 · 标准模式-2245c5c5",
    "name": "温蒂 · 标准模式",
    "hash": "2245c5c5",
    "size": 547562,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/2245c5c5.webp"
  },
  {
    "id": "温迪 · 标准模式-882b9bc8",
    "name": "温迪 · 标准模式",
    "hash": "882b9bc8",
    "size": 2179558,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/882b9bc8.webp"
  },
  {
    "id": "满穗 · 标准模式-7ffb28ac",
    "name": "满穗 · 标准模式",
    "hash": "7ffb28ac",
    "size": 2932257,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/7ffb28ac.webp"
  },
  {
    "id": "爱莉希雅 · 标准模式-23b004c3",
    "name": "爱莉希雅 · 标准模式",
    "hash": "23b004c3",
    "size": 7998550,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/23b004c3.webp"
  },
  {
    "id": "珂莱塔 · 标准模式-809a32db",
    "name": "珂莱塔 · 标准模式",
    "hash": "809a32db",
    "size": 3246253,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/809a32db.webp"
  },
  {
    "id": "珊瑚宫心海 · 标准模式-9879f170",
    "name": "珊瑚宫心海 · 标准模式",
    "hash": "9879f170",
    "size": 3434026,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/9879f170.webp"
  },
  {
    "id": "皮蛋 · 标准模式-5b3f0dec",
    "name": "皮蛋 · 标准模式",
    "hash": "5b3f0dec",
    "size": 766786,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/5b3f0dec.webp"
  },
  {
    "id": "籽岷 · 标准模式-5b7b5147",
    "name": "籽岷 · 标准模式",
    "hash": "5b7b5147",
    "size": 1573536,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/5b7b5147.webp"
  },
  {
    "id": "粉红天使 · 标准模式-4caa28ac",
    "name": "粉红天使 · 标准模式",
    "hash": "4caa28ac",
    "size": 1560317,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/4caa28ac.webp"
  },
  {
    "id": "经典小键盘 · 标准模式-3acb6368",
    "name": "经典小键盘 · 标准模式",
    "hash": "3acb6368",
    "size": 1156097,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/3acb6368.webp"
  },
  {
    "id": "经典小键盘 · 键盘模式-d168f46c",
    "name": "经典小键盘 · 键盘模式",
    "hash": "d168f46c",
    "size": 1061945,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/d168f46c.webp"
  },
  {
    "id": "绪山真寻 · 标准模式-c3f9d83a",
    "name": "绪山真寻 · 标准模式",
    "hash": "c3f9d83a",
    "size": 2633893,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/c3f9d83a.webp"
  },
  {
    "id": "罗小黑 · 标准模式-7cce4278",
    "name": "罗小黑 · 标准模式",
    "hash": "7cce4278",
    "size": 2331506,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/7cce4278.webp"
  },
  {
    "id": "艾瑟雅 · 标准模式-b4113818",
    "name": "艾瑟雅 · 标准模式",
    "hash": "b4113818",
    "size": 1850055,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/b4113818.webp"
  },
  {
    "id": "莫宁 · 标准模式-2b5d8f48",
    "name": "莫宁 · 标准模式",
    "hash": "2b5d8f48",
    "size": 4528141,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/2b5d8f48.webp"
  },
  {
    "id": "菲比 · 标准模式-fa50fc51",
    "name": "菲比 · 标准模式",
    "hash": "fa50fc51",
    "size": 4358934,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/fa50fc51.webp"
  },
  {
    "id": "送葬人 · 标准模式-16b9c6e1",
    "name": "送葬人 · 标准模式",
    "hash": "16b9c6e1",
    "size": 698689,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/16b9c6e1.webp"
  },
  {
    "id": "逍遥散人 · 标准模式-7bd1c9d2",
    "name": "逍遥散人 · 标准模式",
    "hash": "7bd1c9d2",
    "size": 1172492,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/7bd1c9d2.webp"
  },
  {
    "id": "逍遥散人 · 键盘模式-ae48aefa",
    "name": "逍遥散人 · 键盘模式",
    "hash": "ae48aefa",
    "size": 799629,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/ae48aefa.webp"
  },
  {
    "id": "邦布 · 标准模式-bbad00a0",
    "name": "邦布 · 标准模式",
    "hash": "bbad00a0",
    "size": 1247690,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/bbad00a0.webp"
  },
  {
    "id": "银狼 · 标准模式-e2d33ebb",
    "name": "银狼 · 标准模式",
    "hash": "e2d33ebb",
    "size": 13794894,
    "parameterDriven": true,
    "bundled": true,
    "cover": "models/e2d33ebb.webp"
  },
  {
    "id": "镜流 · 手柄模式-1a8cfd13",
    "name": "镜流 · 手柄模式",
    "hash": "1a8cfd13",
    "size": 16160555,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/1a8cfd13.webp"
  },
  {
    "id": "镜流 · 标准模式-4d57ee6a",
    "name": "镜流 · 标准模式",
    "hash": "4d57ee6a",
    "size": 15622375,
    "parameterDriven": true,
    "bundled": true,
    "cover": "models/4d57ee6a.webp"
  },
  {
    "id": "阮梅 · 手柄模式-d67633e1",
    "name": "阮梅 · 手柄模式",
    "hash": "d67633e1",
    "size": 10963396,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/d67633e1.webp"
  },
  {
    "id": "阮梅 · 标准模式-2d151035",
    "name": "阮梅 · 标准模式",
    "hash": "2d151035",
    "size": 11549637,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/2d151035.webp"
  },
  {
    "id": "阮梅 · 键盘模式-7c5061f6",
    "name": "阮梅 · 键盘模式",
    "hash": "7c5061f6",
    "size": 13096545,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/7c5061f6.webp"
  },
  {
    "id": "魈二代 · 标准模式-6f5899d8",
    "name": "魈二代 · 标准模式",
    "hash": "6f5899d8",
    "size": 2424292,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/6f5899d8.webp"
  },
  {
    "id": "鹿头 · 标准模式-58804431",
    "name": "鹿头 · 标准模式",
    "hash": "58804431",
    "size": 2891463,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/58804431.webp"
  },
  {
    "id": "黄衣之主 · 标准模式-a214c765",
    "name": "黄衣之主 · 标准模式",
    "hash": "a214c765",
    "size": 4466599,
    "parameterDriven": true,
    "bundled": false,
    "cover": "models/a214c765.webp"
  }
]

export function storeModelUrl(m: StoreModel): string {
  return `${assetBase}/${m.hash}.zip`
}
/** 国内镜像兜底（与自动更新同策略） */
export function storeModelMirrorUrls(m: StoreModel): string[] {
  const u = storeModelUrl(m)
  return [u, `https://gh-proxy.com/${u}`, `https://ghproxy.net/${u}`]
}
