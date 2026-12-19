from pathlib import Path
import struct,json,ast
root=Path(__file__).resolve().parents[1]
project=json.loads((root/'RiftUE.uproject').read_text())
assert project['EngineAssociation']=='5.7'
ast.parse((root/'Tools/materials.py').read_text())
data=(root/'Content/RiftData/City.bin').read_bytes()
p=0
keys=set()
tri=0
while p<len(data):
    key,n,m=struct.unpack_from('<3I',data,p)
    assert key not in keys and n>0 and m%3==0
    keys.add(key)
    p+=12+n*36
    assert max(struct.unpack_from('<%dI'%m,data,p))<n
    tri+=m//3
    p+=4*m
assert p==len(data) and keys=={0,1,3,10,20,22,30,40,50,60}
print('Verified',len(keys),'sections and',tri,'triangles')
