from tools.audit_pen_coverage import board_state, inventory
import pytest


def frame(code, key, width):
    return dict(name=f"{code} 名称", id=key, width=width, height=844, type="frame")


def entry(code, key, width):
    return dict(code=code, title="名称", id=key, width=width, height=844, path=code.lower())


def test_distinguishes_route_identity_from_visual_and_interaction_verification():
    source = {"children": [{"children": [frame("B02D", "web", 1360)]},
                           {"children": [frame("B02a", "mini", 390)]}]}
    rows = inventory(source, [entry("B02D", "web", 1360)], [entry("B02a", "mini", 390)], set())
    assert [(row["state"], row["identity"]) for row in rows] == [
        ("展开状态", "匹配"), ("页面变体", "缺少注册入口")]
    assert all(row["visual"] == row["interaction"] == "待逐页验收" for row in rows)
    assert board_state("B30F1") == "附件状态"
    assert board_state("B30V2") == "语音状态"


def test_inventory_rejects_duplicate_board_codes():
    source = {"children": [{"children": [frame("B02", "one", 1360), frame("B02", "two", 1360)]},
                           {"children": []}]}
    with pytest.raises(ValueError, match="Duplicate Pen board"):
        inventory(source, [entry("B02", "one", 1360)], [], set())
