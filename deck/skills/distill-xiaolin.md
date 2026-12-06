# 小林 CS-Base / 面经蒸馏
按章节或面经拆分独立问题，每张卡仅一个核心概念，3–5 条可分别判断对错的原子得分点；答案简洁，保留适用条件和因果。以输入章节路径为来源线索，用 source_ref 记录原文路径和真实章节/图解锚点，不复制长篇正文；原文未说明的事实标注待核对。沿同一主题命名追问链。面经先与 existingCards 或 existingTitles 对比，同义问题返回 matched_existing_card_id，勿重复造题；不同机制才新建。输出严格 JSON 对象 cards 数组，每项 title、pillar、category、chain、freq、tags、rubric、answer，可选 id、source_ref、matched_existing_card_id、difficulty、lc_slug。
