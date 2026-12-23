"""Join partial runs of things.py: python merge.py <out work> <work>..."""
import pickle, sys
out, *parts = sys.argv[1:]
all_ = dict(mesh={}, tiles={}, place={})
for p in parts:
    d = pickle.load(open(p + '/things.pkl', 'rb'))
    for k in all_:
        for a, b in d[k].items():
            all_[k][a] = max(b, all_[k].get(a, 0)) if k == 'tiles' else b
pickle.dump(all_, open(out + '/things.pkl', 'wb'))
print(len(all_['mesh']), 'kinds', sum(len(q['f']) for m in all_['mesh'].values() for q in m), 'triangles', len(all_['tiles']), 'pictures', sum(v * v for v in all_['tiles'].values()) / 2048 / 2048, 'of a 2048 sheet')
drawn = sum(sum(len(q['f']) for q in all_['mesh'][k]) * len(s) for k, s in all_['place'].items() if k in all_['mesh'])
print('placed', sum(len(s) for s in all_['place'].values()), 'drawn triangles', drawn)
