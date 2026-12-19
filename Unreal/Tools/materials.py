"""Executed by UnrealEditor PythonScript commandlet after compiling RiftUEEditor."""
import os
import unreal as u
project=os.path.abspath(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()))
dest='/Game/RiftMaterials'
assets=u.AssetToolsHelpers.get_asset_tools()
edit=u.MaterialEditingLibrary
save=u.EditorAssetLibrary
save.make_directory(dest)
for idx,filename in enumerate([None,'block','face','leaf','face1','face2','face3']):
    name='RiftSurface'+str(idx)
    path=dest+'/'+name
    mat=save.load_asset(path) if save.does_asset_exist(path) else assets.create_asset(name,dest,u.Material,u.MaterialFactoryNew())
    edit.delete_all_material_expressions(mat)
    mat.set_editor_property('two_sided',True)
    def node(kind,x,y):
        return edit.create_material_expression(mat,kind,x,y)
    tint=node(u.MaterialExpressionVertexColor,-630,100)
    result=tint
    if filename:
        task=u.AssetImportTask()
        src=os.path.join(project,'Tools' if idx==3 else '../public',filename+'.png')
        for key,value in dict(filename=os.path.abspath(src),destination_path=dest,automated=True,replace_existing=True,save=True).items():
            task.set_editor_property(key,value)
        assets.import_asset_tasks([task])
        tex=save.load_asset(dest+'/'+filename)
        assert tex,src
        sample=node(u.MaterialExpressionTextureSample,-630,-220)
        sample.set_editor_property('texture',tex)
        result=node(u.MaterialExpressionMultiply,-290,0)
        assert edit.connect_material_expressions(sample,'RGB',result,'A')
        assert edit.connect_material_expressions(tint,'',result,'B')
        if idx==3:
            mat.set_editor_property('blend_mode',u.BlendMode.BLEND_MASKED)
            assert edit.connect_material_property(sample,'A',u.MaterialProperty.MP_OPACITY_MASK)
    assert edit.connect_material_property(result,'',u.MaterialProperty.MP_BASE_COLOR)
    rough=node(u.MaterialExpressionScalarParameter,-250,260)
    rough.set_editor_property('parameter_name','Roughness')
    rough.set_editor_property('default_value',0.7)
    assert edit.connect_material_property(rough,'',u.MaterialProperty.MP_ROUGHNESS)
    edit.recompile_material(mat)
    save.save_loaded_asset(mat,False)
open(os.path.join(project,'Saved','surfaces.ready'),'w').close()
