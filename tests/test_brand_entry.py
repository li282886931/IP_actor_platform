from tools.brand_entry import entry
import pytest

def test_brand_entry_keeps_distinct_assets_and_public_root():
    page='<html><head><script type="module" src="/assets/current.js"></script><link rel="stylesheet" href="/assets/base.css"></head><body><div id="root"></div></body></html>'
    merged=entry(page,page.replace('current.js','brand.js'))
    assert merged.count('await import(src)')==1 and merged.count('id="root"')==1
    assert 'src="/assets/current.js"' not in merged
    assert '["/assets/current.js",["/assets/base.css"]]' in merged
    assert '["/assets/brand.js",["/assets/base.css"]]' in merged
    assert 'type="module"' in merged and 'MutationObserver' in merged
    with pytest.raises(ValueError):entry('',page)
